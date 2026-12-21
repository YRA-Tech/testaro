# © 2026 Jeff Witt.
#
# Licensed under the MIT License. See LICENSE file at the project root or
# https://opensource.org/license/mit/ for details.
#
# SPDX-License-Identifier: MIT

# Reference container image for Testaro. See CONTAINERS.md for usage.
#
# The base-image tag must match the version of the playwright package in
# package-lock.json, so that the browsers baked into the image are the ones
# the installed Playwright expects.
FROM mcr.microsoft.com/playwright:v1.66.1-noble

# Install a headless Java runtime for the nuVnu test (vnu-jar); baking it in
# prevents vnu-jar from downloading a Temurin runtime over the network on
# first use. Also install unzip, which Puppeteer's browser downloader needs
# during `npm ci` and which the base image lacks.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openjdk-17-jre-headless unzip \
  && rm -rf /var/lib/apt/lists/*

# Replace the Node.js of the base image with the official Node.js build of the
# version in .nvmrc. Since v1.66.0 the base image has an official build in
# /usr/local (26.15.1 in v1.66.1-noble), which the new one is unpacked over;
# before that it had the NodeSource nodejs package, which is removed if present.
# The SHA-256 sums are those of https://nodejs.org/dist/v26.14.0/SHASUMS256.txt;
# when .nvmrc changes, change the version and both sums here, too. The base
# image already has libatomic1, which the official build needs.
RUN set -eu; \
  nodeVersion=26.14.0; \
  case "$(dpkg --print-architecture)" in \
    amd64) nodeArch=x64; nodeSha256=a7fa9204c3f21869de0e3e6658ad8fbd119ade99de373d5791c3b72a7f34341c ;; \
    arm64) nodeArch=arm64; nodeSha256=206121672327663b8b41d73a3a72bd412f4e5d336aad55cbdb3abe4af06787c7 ;; \
    *) echo "No official Node.js build for this architecture" >&2; exit 1 ;; \
  esac; \
  tarball="node-v${nodeVersion}-linux-${nodeArch}.tar.gz"; \
  curl -fsSLo "/tmp/${tarball}" "https://nodejs.org/dist/v${nodeVersion}/${tarball}"; \
  echo "${nodeSha256}  /tmp/${tarball}" | sha256sum -c -; \
  if dpkg -s nodejs >/dev/null 2>&1; then apt-get purge -y nodejs; fi; \
  rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/include/node; \
  tar -xzf "/tmp/${tarball}" -C /usr/local --strip-components=1 --no-same-owner; \
  rm "/tmp/${tarball}"; \
  test "$(node --version)" = "v${nodeVersion}"; \
  npm --version

# Run as the unprivileged user provided by the Playwright base image.
USER pwuser
WORKDIR /home/pwuser/testaro

# Install the dependencies first, for build-layer caching. The Puppeteer
# that accessibility-checker depends on downloads its own Chromium during
# this step (into ~/.cache/puppeteer), so that browser is also baked into
# the image, pinned by package-lock.json. Playwright's browsers are already
# in the base image.
COPY --chown=pwuser:pwuser package.json package-lock.json ./
RUN npm ci

# Copy the application.
COPY --chown=pwuser:pwuser . .

# Directories for jobs and reports when watching a directory; mount volumes
# here (see CONTAINERS.md and docker-compose.yml).
ENV JOBDIR=/home/pwuser/testaro/watch/jobs \
    REPORTDIR=/home/pwuser/testaro/watch/reports
RUN mkdir -p watch/jobs/todo watch/jobs/done watch/reports/raw

# Chromium's sandbox requires unprivileged user-namespace cloning, which the
# default Docker seccomp policy blocks. This default disables the sandbox
# for Playwright's Chromium. To keep the sandbox instead,
# run the container with a seccomp profile that permits user-namespace
# cloning and set this variable to false. See CONTAINERS.md.
ENV TESTARO_CHROMIUM_NO_SANDBOX=true

# Testaro forks a child process per test act, and some tools relaunch
# browsers repeatedly, so zombie reaping matters: run the container with an
# init process (`docker run --init`; in Compose, `init: true`).
CMD ["node", "call", "dirWatch", "true", "300"]
