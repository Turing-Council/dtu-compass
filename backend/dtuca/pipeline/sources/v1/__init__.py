"""The v1 historical dataset as a pipeline source (issue #46): ``files`` names and pins it,
``parse`` reads it (pure), ``load`` fetches it into the raw store and merges it into the corpus."""

from dtuca.pipeline.sources.v1.files import COMMIT
from dtuca.pipeline.sources.v1.load import V1Data, V1Missing, fetch_v1, load_v1, merge_v1

__all__ = ["COMMIT", "V1Data", "V1Missing", "fetch_v1", "load_v1", "merge_v1"]
