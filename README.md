# 🐝 Hivemind

**AI Agent Swarm Orchestration System**

Hivemind lets you orchestrate multiple AI coding agents from a beautiful web dashboard. Talk to CONDUCTOR, and it manages a team of specialized agents (FORGE, SENTINEL, ORACLE, NEXUS, SCRIBE) that work in parallel on your codebase.

![Dashboard Preview](docs/dashboard-preview.png)

## ✨ Features

- **🎯 CONDUCTOR** - Your AI orchestrator that manages the swarm
- **🔨 FORGE** - Code generation and implementation
- **🛡️ SENTINEL** - Testing and validation
- **🔮 ORACLE** - Research and analysis
- **🔗 NEXUS** - Integration and coordination
- **📝 SCRIBE** - Documentation and writing
- **📊 Real-time Dashboard** - Monitor all agents, costs, and activity
- **💰 Cost Tracking** - Per-agent cost breakdown
- **🎚️ Model Profiles** - Switch between Cruise/Fast/Turbo/Cosmic modes
- **🔄 Draggable UI** - Customize your layout

## 🚀 Quick Start

### Prerequisites

- Node.js 18+
- Python 3.10+
- tmux
- Git

### Installation

```bash
# Clone the repo
git clone https://github.com/yourusername/hivemind.git
cd hivemind

# Copy environment template
cp .env.example .env
# Edit .env and add your API keys

# Install and build
cd dashboard
npm install
npm run build

# Start the dashboard
node server/api.js &
npx serve -s dist -l 5173 &

# Open http://localhost:5173
```

### API Keys

You need at least one of these:

- **OpenRouter** (recommended): Get a key at [openrouter.ai](https://openrouter.ai)
- **Anthropic**: Get a key at [console.anthropic.com](https://console.anthropic.com)

## 📁 Project Structure

```
hivemind/
├── dashboard/           # React frontend + Express API
│   ├── src/            # React components
│   ├── server/         # API server
│   └── package.json
├── mcp/                # MCP server + agent prompts
│   ├── hivemind_mcp.py
│   ├── CONDUCTOR_PROMPT.md
│   └── AGENT_PROMPTS/
├── docs/               # Documentation
└── bin/                # CLI tools (coming soon)
```

## 🎚️ Model Profiles

| Profile | Icon | Models | Cost |
|---------|------|--------|------|
| **Cruise** | 🐢 | DeepSeek | ~$0.14/M tokens |
| **Fast** | 🐇 | Sonnet + DeepSeek | ~$1-3/M |
| **Turbo** | 🚀 | Opus + Sonnet | ~$5-15/M |
| **Cosmic** | 💎 | All Opus 4.5 | ~$5-25/M |

## 🔧 Configuration

Settings are stored in `dashboard/settings.json` (created on first run).

Key settings:
- `MODEL_FORGE` - Model for code generation
- `MODEL_SENTINEL` - Model for testing
- `MODEL_ORACLE` - Model for research
- `MODEL_NEXUS` - Model for integration
- `MODEL_SCRIBE` - Model for documentation

## 🛡️ Security

- **Never commit** `settings.json` or `.env` - they contain API keys
- Agents run in tmux with shell access - be careful what tasks you assign
- For production, use a reverse proxy with authentication

## 📜 License

MIT License - See [LICENSE](LICENSE)

## 🙏 Credits

Created by **StevenFett** - December 2025

Built with:
- [Aider](https://aider.chat) - AI coding assistant
- [React](https://react.dev) - Frontend framework
- [Tailwind CSS](https://tailwindcss.com) - Styling
- [FastMCP](https://github.com/jlowin/fastmcp) - MCP server framework
