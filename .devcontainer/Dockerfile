FROM mcr.microsoft.com/devcontainers/typescript-node:4-24-trixie

USER node

RUN npm install -g @anthropic-ai/claude-code
RUN sudo apt update -y && sudo apt install -y curl
RUN sudo install -dm 755 /etc/apt/keyrings
RUN curl -fSs https://mise.en.dev/gpg-key.pub | sudo tee /etc/apt/keyrings/mise-archive-keyring.asc 1> /dev/null
RUN echo "deb [signed-by=/etc/apt/keyrings/mise-archive-keyring.asc] https://mise.en.dev/deb stable main" | sudo tee /etc/apt/sources.list.d/mise.list
RUN sudo apt update -y
RUN sudo apt install -y mise
RUN mise install gh

WORKDIR /workspaces
RUN mise use gh
COPY . /workspaces

RUN echo 'eval "$(mise activate bash)"' >> /home/node/.bashrc

USER root

RUN chmod 1777 /tmp

RUN mkdir -p /home/node/.vscode-server \
 && chown -R node:node /home/node \
 && chown -R node:node /workspaces

USER node


