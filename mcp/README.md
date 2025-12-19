# Hivemind MCP Server

An MCP (Model Context Protocol) server for orchestrating AI agents via tmux sessions. Designed to work with Cursor as the human interface.

## What It Does

```
┌─────────────────────────────────────────────────────────┐
│                       CURSOR                             │
│                                                          │
│   Conductor: "Spawn an agent named FORGE with aider"    │
│                                                          │
│   [MCP Tool Call: tmux_spawn]                           │
│                                                          │
│   Conductor: "Done. FORGE is running in tmux."          │
│                                                          │
└─────────────────────────────────────────────────────────┘
                          │
                          │ MCP
                          ↓
┌─────────────────────────────────────────────────────────┐
│                  HIVEMIND MCP SERVER                     │
│                                                          │
│   tmux_spawn → creates tmux session with aider          │
│   tmux_read  → captures agent output                    │
│   tmux_send  → sends commands to agent                  │
│                                                          │
└─────────────────────────────────────────────────────────┘
                          │
                          ↓
┌─────────────────────────────────────────────────────────┐
│                       TMUX                               │
│                                                          │
│   Session: hive-forge                                   │
│   └── aider --model claude-3-5-sonnet --yes             │
│                                                          │
│   Session: hive-sentinel                                │
│   └── aider --model ollama/codellama:13b --yes          │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

## Installation

```bash
# Clone or copy the files
cd hivemind_mcp

# Install dependencies
pip install -r requirements.txt

# Test it runs
python hivemind_mcp.py --help
```

## MCP Tools Available

### tmux Tools

| Tool | Description |
|------|-------------|
| `tmux_list` | List all agent sessions |
| `tmux_spawn` | Start a new agent in tmux |
| `tmux_kill` | Stop an agent session |
| `tmux_send` | Send input/commands to an agent |
| `tmux_read` | Read recent output from an agent |
| `tmux_attach_info` | Get attach command for a session |

### Hivemind File Tools

| Tool | Description |
|------|-------------|
| `hivemind_status` | Read .hivemind/STATUS.md |
| `hivemind_messages` | Read .hivemind/MESSAGES.md |
| `hivemind_write_message` | Write a message to MESSAGES.md |

## Cursor Configuration

Add to your Cursor MCP settings (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "hivemind": {
      "command": "python",
      "args": ["/path/to/hivemind_mcp/hivemind_mcp.py"],
      "env": {
        "HIVEMIND_PROJECT_DIR": "/path/to/your/project",
        "HIVEMIND_TMUX_PREFIX": "hive"
      }
    }
  }
}
```

Or for HTTP transport (remote server):

```json
{
  "mcpServers": {
    "hivemind": {
      "url": "http://your-server:8000/mcp"
    }
  }
}
```

## Usage Examples

### Spawn an Agent

```
Conductor, spawn an agent named FORGE using aider with claude-3-5-sonnet.
Have it work on the /src/api directory.
```

The MCP server will:
1. Create tmux session `hive-forge`
2. Start `aider --model claude-3-5-sonnet --yes`
3. Set working directory to /src/api

### Check Agent Output

```
What's FORGE working on right now?
```

The MCP server will:
1. Call `tmux_read` on `hive-forge`
2. Return the last 50 lines of terminal output

### Send a Task to Agent

```
Tell FORGE to add rate limiting to all endpoints.
```

The MCP server will:
1. Call `tmux_send` to `hive-forge`
2. Send the text + Enter key

### List All Agents

```
What agents are running?
```

The MCP server will:
1. Call `tmux_list`
2. Return all `hive-*` sessions with status

## Supported Agent Programs

| Program | Command Generated |
|---------|-------------------|
| `aider` | `aider --model {model} --yes` |
| `claude` | `claude --dangerously-skip-permissions` |
| `ollama` | `aider --model ollama/{model} --yes` |
| `custom` | Your custom command |

## Git Worktrees

For isolated branch work (like Claude Squad):

```python
tmux_spawn(
    name="api-refactor",
    program="aider",
    model="claude-3-5-sonnet",
    use_worktree=True,
    branch_name="feature/api-refactor"
)
```

This creates:
- Worktree at `.worktrees/api-refactor/`
- Branch `squad/feature/api-refactor`
- Agent working in isolated directory

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `HIVEMIND_PROJECT_DIR` | Current directory | Default project root |
| `HIVEMIND_TMUX_PREFIX` | `hive` | Prefix for tmux sessions |

## Running the Server

### Local (stdio transport)

```bash
python hivemind_mcp.py
```

### Remote (HTTP transport)

```bash
python hivemind_mcp.py --http --port 8000
```

## Prerequisites

- Python 3.10+
- tmux installed
- aider-chat installed (for aider agents)
- claude CLI installed (for claude agents)
- ollama running (for ollama agents)
