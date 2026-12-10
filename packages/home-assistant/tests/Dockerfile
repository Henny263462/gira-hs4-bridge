# Test image for the Home Assistant integration (Home Assistant does not run on Windows).
#   docker build -t gira-hs-ha-test -f tests/Dockerfile tests
#   docker run --rm -v "$PWD:/work" -v "$PWD/../../fixtures/projects/synthetic:/fixtures:ro" gira-hs-ha-test
FROM python:3.13-bookworm
COPY --from=node:22-bookworm-slim /usr/local/bin/node /usr/local/bin/node
RUN pip install --no-cache-dir pytest-homeassistant-custom-component
ENV GIRA_FIXTURES_DIR=/fixtures \
    PYTHONDONTWRITEBYTECODE=1
WORKDIR /work
CMD ["python", "-m", "pytest", "-q", "-p", "no:cacheprovider"]
