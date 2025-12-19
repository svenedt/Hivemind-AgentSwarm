# =============================================================================
# HIVEMIND ORCHESTRATOR CONTAINER
# =============================================================================
# 
# A self-contained orchestration environment with:
# - tmux for session management
# - aider for AI coding agents
# - git for version control
# - SSH for reaching edge targets
# - MCP server for Cursor integration
#
# Build:
#   docker build -t hivemind-orch .
#
# Run:
#   docker run -it --name moa-orch \
#     -v /path/to/project:/workspace \
#     -v ~/.ssh:/home/hive/.ssh:ro \
#     -e ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY \
#     -e OLLAMA_HOST=http://host.docker.internal:11434 \
#     hivemind-orch
#
# =============================================================================

FROM python:3.11-slim

LABEL maintainer="Steven Crawford"
LABEL description="Hivemind Orchestrator - AI agent swarm container"

# =============================================================================
# System Dependencies
# =============================================================================

RUN apt-get update && apt-get install -y --no-install-recommends \
    # Core tools
    tmux \
    git \
    curl \
    wget \
    ssh-client \
    # Editor for manual intervention
    vim-tiny \
    # Process management
    procps \
    # For aider/git operations
    ca-certificates \
    # Clean up
    && rm -rf /var/lib/apt/lists/*

# =============================================================================
# Create non-root user
# =============================================================================

RUN useradd -m -s /bin/bash hive \
    && mkdir -p /workspace \
    && chown hive:hive /workspace

# =============================================================================
# Python Dependencies
# =============================================================================

COPY requirements.txt /tmp/requirements.txt

RUN pip install --no-cache-dir -r /tmp/requirements.txt \
    && pip install --no-cache-dir \
    # Aider for AI coding
    aider-chat \
    # Git operations
    gitpython \
    && rm /tmp/requirements.txt

# =============================================================================
# MCP Server
# =============================================================================

COPY hivemind_mcp.py /opt/hivemind/hivemind_mcp.py
COPY CONDUCTOR_PROMPT.md /opt/hivemind/CONDUCTOR_PROMPT.md

# =============================================================================
# Hivemind Templates
# =============================================================================

RUN mkdir -p /opt/hivemind/templates/.hivemind

# STATUS.md template
RUN cat > /opt/hivemind/templates/.hivemind/STATUS.md << 'EOF'
# SWARM STATUS

## Active Agents

| Agent | Task | Status | Since |
|-------|------|--------|-------|
| - | - | - | - |

## Completed Today

| Agent | Task | Completed | Summary |
|-------|------|-----------|---------|
| - | - | - | - |

## Blockers

None currently.
EOF

# MESSAGES.md template
RUN cat > /opt/hivemind/templates/.hivemind/MESSAGES.md << 'EOF'
# MESSAGES

Inter-agent and conductor communication log.

## ACTIVE

<!-- New messages go here -->

## RESOLVED

<!-- Completed message threads -->
EOF

# CONTRACTS.md template
RUN cat > /opt/hivemind/templates/.hivemind/CONTRACTS.md << 'EOF'
# AGENT CONTRACTS

## Territories

Define which agents own which parts of the codebase.

| Agent Role | Territory | Notes |
|------------|-----------|-------|
| FORGE | /src | Core implementation |
| SENTINEL | /tests | Test coverage |
| ORACLE | /docs | Documentation |

## Rules of Engagement

1. Stay in your territory unless explicitly told otherwise
2. Commit frequently with clear messages
3. If blocked, write to MESSAGES.md immediately
4. Update STATUS.md when starting/completing tasks
5. Never delete files without explicit permission

## Communication Protocol

- **REQUEST**: Asking for something
- **RESPONSE**: Answering a request
- **ALERT**: Something needs attention
- **INFO**: FYI, no action needed
EOF

# =============================================================================
# tmux Configuration
# =============================================================================

RUN cat > /home/hive/.tmux.conf << 'EOF'
# Hivemind tmux config

# Better prefix
set -g prefix C-a
unbind C-b
bind C-a send-prefix

# Easy reload
bind r source-file ~/.tmux.conf \; display "Reloaded"

# Split panes with | and -
bind | split-window -h -c "#{pane_current_path}"
bind - split-window -v -c "#{pane_current_path}"

# Navigate panes with vim keys
bind h select-pane -L
bind j select-pane -D
bind k select-pane -U
bind l select-pane -R

# Mouse support
set -g mouse on

# History
set -g history-limit 50000

# Start windows and panes at 1
set -g base-index 1
setw -g pane-base-index 1

# Status bar
set -g status-style 'bg=#333333 fg=#ffffff'
set -g status-left '[#S] '
set -g status-right '%H:%M'

# Renumber windows
set -g renumber-windows on

# Don't rename windows automatically
set -g allow-rename off
EOF

RUN chown hive:hive /home/hive/.tmux.conf

# =============================================================================
# Git Configuration
# =============================================================================

RUN git config --system user.name "Hivemind Agent" \
    && git config --system user.email "hivemind@local" \
    && git config --system init.defaultBranch main \
    && git config --system core.autocrlf input

# =============================================================================
# Startup Script
# =============================================================================

RUN cat > /opt/hivemind/start.sh << 'EOF'
#!/bin/bash
set -e

echo "=== Hivemind Orchestrator ==="

# Initialize .hivemind if not present
if [ ! -d "/workspace/.hivemind" ]; then
    echo "Initializing .hivemind directory..."
    cp -r /opt/hivemind/templates/.hivemind /workspace/
fi

# Start MCP server if requested
if [ "$START_MCP" = "true" ]; then
    echo "Starting MCP server on port ${MCP_PORT:-8000}..."
    python /opt/hivemind/hivemind_mcp.py --http --port ${MCP_PORT:-8000} &
fi

# Start tmux or attach
if [ -n "$1" ]; then
    exec "$@"
else
    echo "Starting tmux session 'conductor'..."
    cd /workspace
    exec tmux new-session -s conductor
fi
EOF

RUN chmod +x /opt/hivemind/start.sh

# =============================================================================
# Environment
# =============================================================================

ENV HIVEMIND_PROJECT_DIR=/workspace
ENV HIVEMIND_TMUX_PREFIX=hive
ENV TERM=xterm-256color

# Ollama host (override for your setup)
ENV OLLAMA_HOST=http://host.docker.internal:11434

# =============================================================================
# Runtime
# =============================================================================

USER hive
WORKDIR /workspace

# Expose MCP server port
EXPOSE 8000

ENTRYPOINT ["/opt/hivemind/start.sh"]
