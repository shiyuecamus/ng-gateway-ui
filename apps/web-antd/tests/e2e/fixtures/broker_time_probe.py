"""Read real broker records with independently implemented, pinned clients."""

import argparse
import hashlib
import importlib.metadata
import json
import logging
import re
import sys
import time
import uuid


def samples(value):
    """Locate canonical samples without depending on a particular output framing."""
    if isinstance(value, dict):
        if "pointId" in value and "sourceTimeStatus" in value:
            yield value
        else:
            for child in value.values():
                yield from samples(child)
    elif isinstance(value, list):
        for child in value:
            yield from samples(child)


def main():
    """Bound the consumer lifetime, record count, bytes and transport buffers."""
    parser = argparse.ArgumentParser()
    parser.add_argument("broker", choices=("kafka", "pulsar"))
    parser.add_argument("url")
    parser.add_argument("freshness", choices=("current", "stale"))
    parser.add_argument("topics", nargs="+")
    parser.add_argument("--commissioning-after-ms", type=int)
    args = parser.parse_args()
    if not sys.flags.isolated or not sys.dont_write_bytecode or sys.prefix == sys.base_prefix:
        raise RuntimeError("The independent peer requires an isolated -I -B virtual environment")
    prefix = "pulsar://" if args.broker == "pulsar" else ""
    endpoint = re.fullmatch(re.escape(prefix) + r"127\.0\.0\.1:([1-9][0-9]{0,4})", args.url)
    if not endpoint or int(endpoint.group(1)) > 65535:
        raise ValueError("Only an owned loopback broker is allowed")
    topic_prefix = "persistent://public/default/" if args.broker == "pulsar" else ""
    formats = {"envelope_json", "kv", "mapped_json", "timeseries_rows"}
    topic = re.fullmatch(re.escape(topic_prefix) + r"ng-time-([a-f0-9]{32})-[a-z_]+", args.topics[0])
    if not topic or len(args.topics) != len(formats) or set(args.topics) != {
        f"{topic_prefix}ng-time-{topic.group(1)}-{fmt}" for fmt in formats
    }:
        raise ValueError("Incomplete, duplicated or unrelated time topics")
    deadline = time.monotonic() + 45
    records = []
    matched = set()
    byte_count = 0

    def record(topic, payload, properties, key, timestamp, **extra):
        nonlocal byte_count
        byte_count += len(payload)
        if len(records) >= 512 or byte_count > 2 * 1024 * 1024:
            raise RuntimeError("Independent consumer exceeded its evidence budget")
        body = json.loads(payload)
        if args.commissioning_after_ms is not None:
            extra["payloadSha256"] = hashlib.sha256(payload).hexdigest()
        records.append(dict(topic=topic, body=body, properties=properties,
                            key=key, brokerTimeMs=timestamp,
                            observedAtMs=time.time_ns() // 1_000_000, **extra))
        if args.commissioning_after_ms is not None:
            point = "setpoint"
            if timestamp < args.commissioning_after_ms:
                return
        else:
            point = "steady-value"
        if any(sample.get("freshness") == args.freshness
               and sample.get("pointKey") == point
               for sample in samples(body)):
            matched.add(topic)

    if args.broker == "kafka":
        import kafka
        from kafka import KafkaConsumer, TopicPartition
        print("NG_REFERENCE", json.dumps({
            "entry": sys.executable, "prefix": sys.prefix, "version": sys.version.split()[0],
            "cacheTag": sys.implementation.cache_tag, "isolated": bool(sys.flags.isolated),
            "noBytecode": sys.dont_write_bytecode, "library": kafka.__version__,
            "modules": [kafka.__file__, sys.modules[KafkaConsumer.__module__].__file__],
        }), file=sys.stderr, flush=True)

        consumer = KafkaConsumer(
            bootstrap_servers=args.url, group_id=None, enable_auto_commit=False,
            auto_offset_reset="earliest", api_version_auto_timeout_ms=10_000,
            request_timeout_ms=15_000, fetch_max_bytes=1024 * 1024,
            max_partition_fetch_bytes=256 * 1024, max_poll_records=64,
            client_id="ng-independent-time-probe",
        )
        try:
            partitions = []
            for topic in args.topics:
                ids = consumer.partitions_for_topic(topic)
                while not ids and time.monotonic() < deadline:
                    time.sleep(0.2)
                    ids = consumer.partitions_for_topic(topic)
                if not ids:
                    raise RuntimeError("Missing native producer topic: " + topic)
                partitions.extend(TopicPartition(topic, number) for number in ids)
            consumer.assign(partitions)
            consumer.seek_to_beginning(*partitions)
            while len(matched) != len(args.topics) and time.monotonic() < deadline:
                for batch in consumer.poll(timeout_ms=500).values():
                    for message in batch:
                        headers = [(key, value.decode("utf-8")) for key, value in message.headers]
                        if len(dict(headers)) != len(headers):
                            raise ValueError("Ambiguous Kafka headers")
                        record(message.topic, message.value, dict(headers),
                               message.key.decode("utf-8"), message.timestamp,
                               headers=headers, timestampType=message.timestamp_type,
                               partition=message.partition, offset=message.offset)
        finally:
            consumer.close(timeout_ms=5000)
        version = importlib.metadata.version("kafka-python")
        if version != kafka.__version__:
            raise RuntimeError("Kafka module and distribution versions disagree")
    else:
        import pulsar
        print("NG_REFERENCE", json.dumps({
            "entry": sys.executable, "prefix": sys.prefix, "version": sys.version.split()[0],
            "cacheTag": sys.implementation.cache_tag, "isolated": bool(sys.flags.isolated),
            "noBytecode": sys.dont_write_bytecode, "library": pulsar.__version__,
            "modules": [pulsar.__file__, sys.modules["_pulsar"].__file__],
        }), file=sys.stderr, flush=True)

        logging.basicConfig(stream=sys.stderr, level=logging.WARNING)
        client = pulsar.Client(args.url, operation_timeout_seconds=10,
                               connection_timeout_ms=5000, io_threads=1,
                               logger=logging.getLogger("ng.time.pulsar"))
        try:
            consumer = client.subscribe(
                args.topics, subscription_name="ng-time-" + uuid.uuid4().hex,
                initial_position=pulsar.InitialPosition.Earliest,
                receiver_queue_size=64,
            )
            while len(matched) != len(args.topics) and time.monotonic() < deadline:
                try:
                    message = consumer.receive(timeout_millis=500)
                except pulsar.Timeout:
                    continue
                record(message.topic_name(), message.data(), message.properties(),
                       message.partition_key(), message.event_timestamp(),
                       publishTimeMs=message.publish_timestamp(),
                       messageId=str(message.message_id()))
                consumer.acknowledge(message)
                records[-1]["acknowledgedMessageId"] = str(message.message_id())
            consumer.close()
        finally:
            client.close()
        version = importlib.metadata.version("pulsar-client")
        if version != pulsar.__version__:
            raise RuntimeError("Pulsar module and distribution versions disagree")

    result = dict(broker=args.broker, clientVersion=version, records=records,
                  matchedTopics=sorted(matched), expectedTopics=sorted(args.topics))
    json.dump(result, sys.stdout, ensure_ascii=False)
    sys.stdout.write("\n")
    if matched != set(args.topics):
        raise RuntimeError("Not every topic delivered " + args.freshness)


if __name__ == "__main__":
    main()
