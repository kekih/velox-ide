FROM ubuntu:22.04

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    bash \
    openssh-client \
    && rm -rf /var/lib/apt/lists/*

COPY velox-ide-server /usr/local/bin/velox-ide-server
RUN chmod +x /usr/local/bin/velox-ide-server

ENV VELOX_PORT=8484
ENV VELOX_BIND=0.0.0.0
ENV VELOX_CONFIG=/data/server.json
ENV VELOX_DATA_DIR=/data
ENV VELOX_WORKSPACE=/workspace

VOLUME ["/data", "/workspace"]
EXPOSE 8484

ENTRYPOINT ["/usr/local/bin/velox-ide-server"]
