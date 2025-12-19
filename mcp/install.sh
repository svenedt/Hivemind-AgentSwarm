#!/bin/bash
# Hivemind Quick Install Script

set -e

echo "🐝 Hivemind Installer"
echo "===================="

# Check prerequisites
command -v node >/dev/null 2>&1 || { echo "❌ Node.js required"; exit 1; }
command -v python3 >/dev/null 2>&1 || { echo "❌ Python 3 required"; exit 1; }
command -v tmux >/dev/null 2>&1 || { echo "❌ tmux required"; exit 1; }
command -v git >/dev/null 2>&1 || { echo "❌ git required"; exit 1; }

echo "✅ Prerequisites OK"

# Check for API key
if [ -z "$OPENROUTER_API_KEY" ] && [ -z "$ANTHROPIC_API_KEY" ]; then
    echo ""
    echo "⚠️  No API key found!"
    echo "Set one of these environment variables:"
    echo "  export OPENROUTER_API_KEY='sk-or-v1-...'"
    echo "  export ANTHROPIC_API_KEY='sk-ant-api03-...'"
    echo ""
    read -p "Continue anyway? (y/n) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
fi

# Install aider if not present
if ! command -v aider &> /dev/null; then
    echo "📦 Installing aider..."
    pip install aider-chat
fi

# Install dashboard dependencies
echo "📦 Installing dashboard dependencies..."
cd "$(dirname "$0")/../hivemind-dashboard" 2>/dev/null || cd hivemind-dashboard
npm install

# Build frontend
echo "🔨 Building frontend..."
npm run build

echo ""
echo "✅ Installation complete!"
echo ""
echo "To start Hivemind:"
echo "  cd hivemind-dashboard"
echo "  node server/api.js &"
echo "  npx serve -s dist -l 5173 &"
echo ""
echo "Then open: http://localhost:5173"
