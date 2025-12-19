# Hivemind Deployment Guide

## Overview

Hivemind is a swarm orchestration system for AI agents. This document covers how to deploy it on new systems.

---

## Prerequisites

### Required Software

| Software | Version | Purpose |
|----------|---------|---------|
| **Node.js** | 18+ | Dashboard API server |
| **Python** | 3.10+ | MCP server |
| **tmux** | 3.0+ | Agent session management |
| **Aider** | 0.80+ | AI coding assistant (agent runtime) |
| **Git** | 2.0+ | Version control |

### Optional Software

| Software | Purpose |
|----------|---------|
| **Ollama** | Local model inference |
| **Docker** | Containerized deployment |

---

## Environment Variables

### Required

```bash
# At least ONE of these is required for agents to work:
export OPENROUTER_API_KEY="sk-or-v1-..."      # OpenRouter API (recommended)
export ANTHROPIC_API_KEY="sk-ant-api03-..."   # Direct Anthropic API
```

### Optional

```bash
export OPENAI_API_KEY="sk-..."                # OpenAI API
export OLLAMA_HOST="http://localhost:11434"   # Local Ollama endpoint
```

---

## Directory Structure

```
hivemind/
├── hivemind-dashboard/          # React frontend + Node.js API
│   ├── src/                     # React components
│   ├── server/                  # Express API server
│   │   └── api.js               # Main API
│   ├── settings.json            # User configuration (gitignored)
│   ├── costs.json               # Cost tracking (gitignored)
│   └── dist/                    # Built frontend
│
├── hivemind_mcp/                # MCP server + prompts
│   ├── hivemind_mcp.py          # FastMCP server
│   ├── CONDUCTOR_PROMPT.md      # Main orchestrator prompt
│   └── AGENT_PROMPTS/           # Role-specific prompts
│       ├── FORGE_PROMPT.md
│       ├── SENTINEL_PROMPT.md
│       ├── ORACLE_PROMPT.md
│       ├── NEXUS_PROMPT.md
│       └── SCRIBE_PROMPT.md
│
└── .cursor/
    └── mcp.json                 # Cursor MCP configuration
```

---

## Installation Steps

### 1. Clone/Copy Files

```bash
# Copy hivemind-dashboard and hivemind_mcp to target system
scp -r hivemind-dashboard user@host:/path/to/
scp -r hivemind_mcp user@host:/path/to/
```

### 2. Install Node.js Dependencies

```bash
cd hivemind-dashboard
npm install
npm run build
```

### 3. Install Python Dependencies

```bash
cd hivemind_mcp
pip install -r requirements.txt
```

### 4. Install Aider

```bash
pip install aider-chat
```

### 5. Configure Environment

Add to `~/.bashrc` or `~/.zshrc`:

```bash
export OPENROUTER_API_KEY="your-key-here"
# OR
export ANTHROPIC_API_KEY="your-key-here"
```

### 6. Configure Cursor MCP (Optional)

Create `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "hivemind": {
      "command": "python",
      "args": ["/path/to/hivemind_mcp/hivemind_mcp.py"],
      "env": {
        "FASTMCP_HOST": "0.0.0.0",
        "FASTMCP_PORT": "8000"
      }
    }
  }
}
```

---

## Running the System

### Start Dashboard API

```bash
cd hivemind-dashboard
node server/api.js &
# Runs on http://localhost:3001
```

### Start Frontend (Development)

```bash
cd hivemind-dashboard
npm run dev
# Runs on http://localhost:5173
```

### Start Frontend (Production)

```bash
cd hivemind-dashboard
npm run build
npx serve -s dist -l 5173 &
```

### Start MCP Server (Optional)

```bash
cd hivemind_mcp
python hivemind_mcp.py &
# Runs on http://localhost:8000
```

---

## Configuration

### settings.json

Created automatically on first run. Key settings:

```json
{
  "OPENROUTER_API_KEY": "sk-or-v1-...",
  "ANTHROPIC_API_KEY": "sk-ant-...",
  "MODEL_FORGE": "openrouter/anthropic/claude-sonnet-4",
  "MODEL_SENTINEL": "openrouter/anthropic/claude-sonnet-4",
  "MODEL_ORACLE": "openrouter/deepseek/deepseek-chat-v3.1",
  "MODEL_NEXUS": "openrouter/deepseek/deepseek-chat-v3.1",
  "MODEL_SCRIBE": "openrouter/deepseek/deepseek-chat-v3.1",
  "PROJECT_DIR": "/path/to/hivemind-dashboard",
  "TMUX_PREFIX": "hive",
  "AUTO_ACCEPT": true
}
```

### Model Profiles

| Profile | Icon | Models | Cost |
|---------|------|--------|------|
| **CRUISE** | 🐢 | All DeepSeek | ~$0.14/M tokens |
| **FAST** | 🐇 | Sonnet + DeepSeek | ~$1-3/M tokens |
| **TURBO** | 🚀 | Opus + Sonnet | ~$5-15/M tokens |
| **COSMIC** | 💎 | All Opus 4.5 | ~$5-25/M tokens |

---

## Ports Used

| Port | Service | Required |
|------|---------|----------|
| 3001 | Dashboard API | Yes |
| 5173 | Dashboard Frontend | Yes |
| 8000 | MCP Server | Optional |
| 11434 | Ollama | Optional |

---

## Troubleshooting

### Agents fail to start

1. Check API keys are set:
   ```bash
   echo $OPENROUTER_API_KEY
   ```

2. Verify aider works:
   ```bash
   aider --model openrouter/anthropic/claude-sonnet-4 --yes
   ```

### tmux sessions not found

1. Check tmux is running:
   ```bash
   tmux list-sessions
   ```

2. Sessions should start with `hive-`:
   ```bash
   tmux list-sessions | grep hive-
   ```

### Dashboard not loading

1. Check API server:
   ```bash
   curl http://localhost:3001/api/agents
   ```

2. Check frontend:
   ```bash
   curl http://localhost:5173
   ```

---

## Security Notes

⚠️ **API Keys**: Never commit `settings.json` to git. It contains API keys.

⚠️ **Network Access**: By default, servers bind to `0.0.0.0`. For production, use a reverse proxy with authentication.

⚠️ **tmux Sessions**: Agents run in tmux with full shell access. Be careful what tasks you give them.

---

## Future: Docker Deployment

```dockerfile
# Planned - not yet implemented
FROM node:18-slim

# Install dependencies
RUN apt-get update && apt-get install -y \
    python3 python3-pip tmux git \
    && rm -rf /var/lib/apt/lists/*

# Install aider
RUN pip3 install aider-chat

# Copy application
COPY hivemind-dashboard /app/dashboard
COPY hivemind_mcp /app/mcp

# Build frontend
WORKDIR /app/dashboard
RUN npm install && npm run build

# Expose ports
EXPOSE 3001 5173 8000

# Start services
CMD ["./start.sh"]
```

---

## Future: Systemd Services

```ini
# /etc/systemd/system/hivemind-api.service
[Unit]
Description=Hivemind Dashboard API
After=network.target

[Service]
Type=simple
User=hivemind
WorkingDirectory=/opt/hivemind/dashboard
ExecStart=/usr/bin/node server/api.js
Restart=always
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

---

*Last updated: Dec 19, 2025*
*Session cost: ~$23*

