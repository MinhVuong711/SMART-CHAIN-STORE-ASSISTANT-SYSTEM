import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPERIMENT = ROOT / "experiment"
SCRIPT = EXPERIMENT / "scripts" / "build-sisd-dataset.py"
DATA = EXPERIMENT / "sisd" / "sisd-labeled-dataset.json"
sys.path.insert(0, str(EXPERIMENT / "scripts"))
import importlib.util
spec = importlib.util.spec_from_file_location("sisd_benchmark", EXPERIMENT / "scripts" / "sisd-classifier-benchmark.py")
bench = importlib.util.module_from_spec(spec); spec.loader.exec_module(bench)

class SisdBenchmarkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run([sys.executable, str(SCRIPT)], check=True, capture_output=True)
        cls.records = json.loads(DATA.read_text(encoding="utf-8"))["records"]

    def test_dataset_shape_and_unique_text(self):
        self.assertEqual(len(self.records), 360)
        self.assertEqual(len({r["id"] for r in self.records}), 360)
        self.assertEqual(len({r["text"] for r in self.records}), 360)
        self.assertEqual({r["intent"] for r in self.records}, set(bench.INTENTS))

    def test_family_disjoint_split(self):
        train, validation, test = bench.split_records(self.records)
        self.assertEqual(len(train) + len(validation) + len(test), 360)
        self.assertTrue(set(r["templateFamily"] for r in train).isdisjoint(r["templateFamily"] for r in validation))
        self.assertTrue(set(r["templateFamily"] for r in train).isdisjoint(r["templateFamily"] for r in test))
        self.assertTrue(set(r["templateFamily"] for r in validation).isdisjoint(r["templateFamily"] for r in test))
        self.assertTrue(set(r["text"] for r in train).isdisjoint(r["text"] for r in test))

    def test_generator_is_deterministic(self):
        first = bench.load_records()
        subprocess.run([sys.executable, str(SCRIPT)], check=True, capture_output=True)
        second = bench.load_records()
        self.assertEqual(first, second)

if __name__ == "__main__":
    unittest.main()
