# syntax=docker/dockerfile:1
# The owner's code workspace (D34): the service behind Projects, its chats, terminal and files, on
# Node and Debian with git, the SSH client, GitHub's CLI and Docker's. Claude Code comes under its
# own terms, so start.sh installs it into the owner's home.
FROM docker:29.10.1-cli@sha256:4e60c31615e83523afbb59773b25d055c0da9edcd5f80a4c6a6eebad49de1a25 AS docker

# node-pty has no prebuilt binary for Linux; it builds against the same Node and glibc as below.
FROM node:26.14.0-trixie@sha256:6d0ae40489ede3f88e546051a5cfb39e4f84390909f8966590da1956b37ad65c AS modules
WORKDIR /modules
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0 AS fetch
ARG GH=2.103.3
ARG COMPOSE=5.7.0
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
	&& rm -rf /var/lib/apt/lists/*
WORKDIR /fetch
RUN curl -fsSL "https://github.com/cli/cli/releases/download/v$GH/gh_${GH}_linux_amd64.tar.gz" | tar -xz \
	&& mv "gh_${GH}_linux_amd64/bin/gh" gh \
	&& curl -fsSLo docker-compose "https://github.com/docker/compose/releases/download/v$COMPOSE/docker-compose-linux-x86_64" \
	&& chmod +x docker-compose

FROM node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389
ENV LANG=C.UTF-8 HOME=/home/owner
# Debian's /etc/profile sets PATH anew for a login shell, which the terminal opens; the agents'
# installers put them into the home's ~/.local/bin.
RUN npm install -g --no-audit --no-fund npm@12.2.3 \
	&& apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git openssh-client \
	&& rm -rf /var/lib/apt/lists/* \
	&& userdel --remove node \
	&& useradd --uid 1000 --create-home --shell /bin/bash owner \
	&& mv /etc/passwd /etc/passwd.base && ln -s /tmp/passwd /etc/passwd \
	&& printf 'PATH="$HOME/.local/bin:$PATH"\n' > /etc/profile.d/home-bin.sh
COPY --from=fetch /fetch/gh /usr/local/bin/gh
COPY --from=docker /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/
COPY --from=fetch /fetch/docker-compose /usr/local/libexec/docker/compose
COPY --from=modules /modules/node_modules /etc/ponistra/node_modules
COPY projects.mjs directives.mjs accounts.mjs acp.mjs cli.mjs engines.mjs hosted.mjs continuity.mjs mcp-stdio.mjs chats.mjs codex.mjs antigravity.mjs recorded.mjs memory.mjs terminal.mjs host.mjs worked.mjs files.mjs agent.mjs folders.mjs /etc/ponistra/
RUN node --input-type=module -e "await import('/etc/ponistra/terminal.mjs'); await import('/etc/ponistra/hosted.mjs')"
# Every chat says through its hooks when it has answered or waits on its owner (D52), for whatever
# settings of its own the owner keeps; a shell command that would wait on itself is refused.
COPY heard.mjs guarded.mjs /etc/ponistra/
# Compose refuses to change the workspace's own project from inside it, whoever types the command.
COPY compose.mjs /etc/ponistra/
RUN printf '#!/bin/sh\nexec /usr/local/bin/node /etc/ponistra/compose.mjs "$@"\n' \
		> /usr/local/libexec/docker/cli-plugins/docker-compose \
	&& chmod +x /usr/local/libexec/docker/cli-plugins/docker-compose
# The workspace's shell reaches a guest's Docker on a Ponistra OS machine through Ponistra.
COPY docker.mjs /etc/ponistra/
RUN printf '#!/bin/sh\nexec /usr/local/bin/node /etc/ponistra/docker.mjs "$@"\n' > /usr/local/bin/ponistra-docker \
	&& chmod +x /usr/local/bin/ponistra-docker \
	&& node --input-type=module -e "await import('/etc/ponistra/docker.mjs'); await import('/etc/ponistra/node_modules/ws/wrapper.mjs')"
# A chat's shell runs `claude` on the chat's account (shell/claude).
COPY token.mjs /etc/ponistra/
COPY shell/claude /etc/ponistra/shell/claude
COPY managed-settings.json /etc/claude-code/managed-settings.json
COPY start.sh /usr/local/bin/start
USER 1000:1000
WORKDIR /home/owner
EXPOSE 8081
ENTRYPOINT ["/usr/local/bin/start"]
