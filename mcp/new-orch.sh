#!/bin/bash
# =============================================================================
# NEW ORCHESTRATOR BOOTSTRAP
# =============================================================================
#
# Creates a new orchestrator for a project.
#
# Usage:
#   ./new-orch.sh <name> <project-path> [mcp-port]
#
# Example:
#   ./new-orch.sh skybridge ~/projects/skybridge 8004
#
# =============================================================================

set -e

# Arguments
ORCH_NAME="${1:?Usage: $0 <name> <project-path> [mcp-port]}"
PROJECT_PATH="${2:?Usage: $0 <name> <project-path> [mcp-port]}"
MCP_PORT="${3:-8000}"

# Resolve absolute path
PROJECT_PATH=$(realpath "$PROJECT_PATH")

echo "=== Creating Orchestrator: $ORCH_NAME ==="
echo "Project: $PROJECT_PATH"
echo "MCP Port: $MCP_PORT"
echo ""

# -----------------------------------------------------------------------------
# Create project directory if needed
# -----------------------------------------------------------------------------
if [ ! -d "$PROJECT_PATH" ]; then
    echo "Creating project directory..."
    mkdir -p "$PROJECT_PATH"
fi

# -----------------------------------------------------------------------------
# Initialize .hivemind directory
# -----------------------------------------------------------------------------
HIVEMIND_DIR="$PROJECT_PATH/.hivemind"

if [ -d "$HIVEMIND_DIR" ]; then
    echo ".hivemind/ already exists, skipping..."
else
    echo "Initializing .hivemind/..."
    mkdir -p "$HIVEMIND_DIR"
    
    # STATUS.md
    cat > "$HIVEMIND_DIR/STATUS.md" << 'EOF'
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

    # MESSAGES.md
    cat > "$HIVEMIND_DIR/MESSAGES.md" << 'EOF'
# MESSAGES

Inter-agent and conductor communication log.

## ACTIVE

<!-- New messages go here -->

## RESOLVED

<!-- Completed message threads -->
EOF

    # CONTRACTS.md
    cat > "$HIVEMIND_DIR/CONTRACTS.md" << 'EOF'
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

    # JOURNAL.md for historical record
    cat > "$HIVEMIND_DIR/JOURNAL.md" << EOF
# HIVEMIND JOURNAL

## $(date +%Y-%m-%d)

Orchestrator initialized.
Project: $ORCH_NAME
Path: $PROJECT_PATH
EOF

fi

# -----------------------------------------------------------------------------
# Create docker-compose override for this orch
# -----------------------------------------------------------------------------
COMPOSE_FILE="$PROJECT_PATH/docker-compose.hivemind.yml"

if [ -f "$COMPOSE_FILE" ]; then
    echo "docker-compose.hivemind.yml already exists, skipping..."
else
    echo "Creating docker-compose.hivemind.yml..."
    cat > "$COMPOSE_FILE" << EOF
# Hivemind Orchestrator for: $ORCH_NAME
# Generated: $(date)

services:
  ${ORCH_NAME}-orch:
    image: hivemind-orch
    container_name: ${ORCH_NAME}-orch
    hostname: ${ORCH_NAME}-orch
    
    volumes:
      - .:/workspace
      - ~/.ssh:/home/hive/.ssh:ro
      - ${ORCH_NAME}-tmux:/tmp/tmux-1000
    
    environment:
      - ANTHROPIC_API_KEY=\${ANTHROPIC_API_KEY}
      - OLLAMA_HOST=http://host.docker.internal:11434
      - HIVEMIND_TMUX_PREFIX=${ORCH_NAME}
      - START_MCP=true
      - MCP_PORT=${MCP_PORT}
    
    ports:
      - "${MCP_PORT}:8000"
    
    tty: true
    stdin_open: true
    restart: unless-stopped

volumes:
  ${ORCH_NAME}-tmux:
EOF
fi

# -----------------------------------------------------------------------------
# Create helper scripts
# -----------------------------------------------------------------------------
echo "Creating helper scripts..."

# Start script
cat > "$PROJECT_PATH/orch-start.sh" << EOF
#!/bin/bash
docker compose -f docker-compose.hivemind.yml up -d
echo "Orchestrator started. Attach with: ./orch-attach.sh"
EOF
chmod +x "$PROJECT_PATH/orch-start.sh"

# Attach script
cat > "$PROJECT_PATH/orch-attach.sh" << EOF
#!/bin/bash
docker compose -f docker-compose.hivemind.yml exec ${ORCH_NAME}-orch tmux attach -t conductor
EOF
chmod +x "$PROJECT_PATH/orch-attach.sh"

# Stop script
cat > "$PROJECT_PATH/orch-stop.sh" << EOF
#!/bin/bash
docker compose -f docker-compose.hivemind.yml down
EOF
chmod +x "$PROJECT_PATH/orch-stop.sh"

# Status script
cat > "$PROJECT_PATH/orch-status.sh" << EOF
#!/bin/bash
echo "=== Container Status ==="
docker compose -f docker-compose.hivemind.yml ps

echo ""
echo "=== tmux Sessions ==="
docker compose -f docker-compose.hivemind.yml exec ${ORCH_NAME}-orch tmux list-sessions 2>/dev/null || echo "No sessions"

echo ""
echo "=== Hivemind Status ==="
cat .hivemind/STATUS.md 2>/dev/null || echo "No status file"
EOF
chmod +x "$PROJECT_PATH/orch-status.sh"

# -----------------------------------------------------------------------------
# Print summary
# -----------------------------------------------------------------------------
echo ""
echo "=== Orchestrator Ready ==="
echo ""
echo "Directory structure:"
echo "  $PROJECT_PATH/"
echo "  ├── .hivemind/"
echo "  │   ├── STATUS.md"
echo "  │   ├── MESSAGES.md"
echo "  │   ├── CONTRACTS.md"
echo "  │   └── JOURNAL.md"
echo "  ├── docker-compose.hivemind.yml"
echo "  ├── orch-start.sh"
echo "  ├── orch-attach.sh"
echo "  ├── orch-stop.sh"
echo "  └── orch-status.sh"
echo ""
echo "Commands:"
echo "  cd $PROJECT_PATH"
echo "  ./orch-start.sh      # Start the orchestrator"
echo "  ./orch-attach.sh     # Attach to tmux"
echo "  ./orch-status.sh     # Check status"
echo "  ./orch-stop.sh       # Stop the orchestrator"
echo ""
echo "MCP Server will be at: http://localhost:$MCP_PORT"
echo ""
echo "Cursor MCP config:"
echo '  {'
echo '    "mcpServers": {'
echo "      \"${ORCH_NAME}\": {"
echo "        \"url\": \"http://localhost:${MCP_PORT}/mcp\""
echo '      }'
echo '    }'
echo '  }'
