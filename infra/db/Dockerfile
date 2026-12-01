# compass-db (SCAL-04, ADR-007 addendum): the official postgres:18 plus a pinned, sha256-checked
# WAL-G for WAL archiving and base backups to R2. Built in CI (.github/workflows/images.yml), never
# on the node. To bump WAL-G: change the version and both checksums (the release's *.sha256 files).
FROM scratch AS walg-amd64
ADD --checksum=sha256:481204eec9ca4418be345eea39da8dc6ff9cbcb16c7c259294b50477dc62f377 \
    https://github.com/wal-g/wal-g/releases/download/v3.0.10/wal-g-pg-24.04-amd64 /wal-g

FROM scratch AS walg-arm64
ADD --checksum=sha256:165c22724471127d2a08cbd3ff33503454f5252f5c5a8ab4aa0116895b880a40 \
    https://github.com/wal-g/wal-g/releases/download/v3.0.10/wal-g-pg-24.04-aarch64 /wal-g

FROM walg-${TARGETARCH} AS walg

FROM postgres:18
COPY --from=walg --chmod=0755 /wal-g /usr/local/bin/wal-g
COPY --chmod=0755 walg-archive.sh walg-backup.sh /usr/local/bin/
# Fails the build if the binary does not run on this base (e.g. a glibc mismatch).
RUN wal-g --version
