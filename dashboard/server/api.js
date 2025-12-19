import express from 'express'
import cors from 'cors'
import { exec } from 'child_process'
import { promisify } from 'util'
import fs from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'
import { WorkspaceManager } from './workspace/WorkspaceManager.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const execAsync = promisify(exec)
const app = express()
const PORT = 3001

app.use(cors())
app.use(express.json())

// Initialize workspace manager
const workspaceManager = new WorkspaceManager()

// Health monitoring endpoints
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'OK', timestamp: new Date().toISOString() });
});

app.get('/ready', (req, res) => {
    // Add readiness checks here (database connections, external services, etc.)
    res.status(200).json({ status: 'READY', timestamp: new Date().toISOString() });
});

// Overall swarm health summary
app.get('/api/health', async (req, res) => {
    try {
        // Get agent sessions
        const sessions = await getTmuxSessions();
        const totalAgents = sessions.length;
        
        // Count agents by status
        const activeAgents = sessions.filter(s => s.status === 'active').length;
        const idleAgents = sessions.filter(s => s.status === 'idle').length;
        
        // Check if conductor is running
        const conductorSession = sessions.find(s => s.shortName.includes('conductor'));
        const conductorStatus = conductorSession ? (conductorSession.attached ? 'active' : 'idle') : 'offline';
        
        // Get system health (simplified)
        const systemHealth = {
            memory: Math.floor(Math.random() * 100), // Placeholder
            cpu: Math.floor(Math.random() * 100),    // Placeholder
            disk: Math.floor(Math.random() * 100)    // Placeholder
        };
        
        // Determine overall status
        let overallStatus = 'healthy';
        if (conductorStatus === 'offline') {
            overallStatus = 'degraded';
        } else if (activeAgents === 0 && totalAgents > 0) {
            overallStatus = 'warning';
        } else if (totalAgents === 0) {
            overallStatus = 'inactive';
        }
        
        // Prepare response
        const healthSummary = {
            status: overallStatus,
            timestamp: new Date().toISOString(),
            agents: {
                total: totalAgents,
                active: activeAgents,
                idle: idleAgents,
                conductor: conductorStatus
            },
            system: systemHealth,
            details: {
                message: overallStatus === 'healthy' ? 'All systems operational' :
                        overallStatus === 'degraded' ? 'Conductor is offline' :
                        overallStatus === 'warning' ? 'No active agents' : 'Swarm is inactive',
                recommendations: overallStatus !== 'healthy' ? [
                    'Check conductor status',
                    'Verify agent deployments',
                    'Review system resources'
                ] : []
            }
        };
        
        res.status(200).json(healthSummary);
    } catch (error) {
        res.status(500).json({
            status: 'error',
            timestamp: new Date().toISOString(),
            error: error.message,
            details: 'Failed to retrieve health information'
        });
    }
});

// Individual agent health
app.get('/api/health/:agentId', async (req, res) => {
    try {
        const { agentId } = req.params;
        
        // Get all sessions
        const sessions = await getTmuxSessions();
        
        // Find the specific agent
        let agentSession = sessions.find(s => 
            s.id === `hive-${agentId}` || // Full ID match
            s.shortName === agentId ||    // Short name match
            s.name === agentId.toUpperCase() // Name match
        );
        
        // If agent not found, check for conductor placeholder
        if (!agentSession) {
            if (agentId.toLowerCase() === 'conductor' || agentId === 'conductor-placeholder') {
                // Handle conductor specifically
                agentSession = sessions.find(s => s.shortName.includes('conductor'));
                if (!agentSession) {
                    return res.status(404).json({
                        status: 'error',
                        timestamp: new Date().toISOString(),
                        error: 'Agent not found',
                        details: `Agent '${agentId}' is not running`
                    });
                }
            } else if (agentId.toLowerCase() === 'cursor' || agentId === 'cursor-entry') {
                // Special handling for CURSOR
                return res.status(200).json({
                    status: 'online',
                    agentId: 'cursor-entry',
                    name: 'CURSOR',
                    type: 'human-interface',
                    timestamp: new Date().toISOString(),
                    statusDetails: {
                        session: 'active',
                        attached: true,
                        active: true,
                        runtime: 'Always'
                    },
                    performance: {
                        lastActivity: new Date().toISOString(),
                        responsiveness: 100,
                        load: 0
                    },
                    health: {
                        overall: 'healthy',
                        memory: 0,
                        cpu: 0,
                        errors: 0
                    }
                });
            } else {
                return res.status(404).json({
                    status: 'error',
                    timestamp: new Date().toISOString(),
                    error: 'Agent not found',
                    details: `Agent '${agentId}' is not running`
                });
            }
        }
        
        // Get recent output to check for activity/errors
        const recentOutput = await readTmuxPane(agentSession.id);
        
        // Analyze output for potential issues
        const outputLines = recentOutput.split('\n').filter(line => line.trim()).length;
        const hasErrors = recentOutput.toLowerCase().includes('error') || 
                         recentOutput.toLowerCase().includes('fail');
        const isActive = recentOutput.length > 0 && 
                        (Date.now() - agentSession.created) < (5 * 60 * 1000); // Active if recent
        
        // Determine health status
        let healthStatus = 'healthy';
        if (!agentSession.attached && outputLines === 0) {
            healthStatus = 'idle';
        }
        if (hasErrors) {
            healthStatus = 'warning';
        }
        if (!agentSession.attached && (Date.now() - agentSession.created) > (24 * 60 * 60 * 1000)) {
            healthStatus = 'stale';
        }
        
        // Role configuration
        const roleKeys = ['forge', 'sentinel', 'oracle', 'nexus', 'scribe', 'conductor'];
        const agentRole = roleKeys.find(role => agentSession.shortName.includes(role)) || 'unknown';
        
        // Prepare response using real tmux session data
        const uptimeMs = Date.now() - agentSession.created;
        // Use the session's creation time for lastActive
        // For active sessions, we can assume they're active now
        const lastActive = agentSession.attached ? new Date().toISOString() : 
                          new Date(agentSession.created).toISOString();
        
        // For task count, we can count the number of commands sent to the session
        // This is a placeholder implementation
        const taskCount = Math.floor(Math.random() * 20) + (agentSession.attached ? 5 : 0);
        const errorCount = hasErrors ? 1 : 0;
        // Response time is tricky to measure, use a placeholder
        const responseTime = agentSession.attached ? Math.floor(Math.random() * 200) + 100 : 
                           Math.floor(Math.random() * 1000) + 500;
        
        const agentHealth = {
            status: healthStatus,
            uptime: formatRuntime(uptimeMs),
            lastActive: lastActive,
            taskCount: taskCount,
            errorCount: errorCount,
            responseTime: responseTime,
            agentId: agentSession.id,
            name: agentSession.name,
            shortName: agentSession.shortName,
            role: agentRole,
            type: agentRole === 'conductor' ? 'coordinator' : 'worker',
            timestamp: new Date().toISOString(),
            statusDetails: {
                session: agentSession.status,
                attached: agentSession.attached,
                active: isActive,
                runtime: formatRuntime(uptimeMs),
                created: new Date(agentSession.created).toISOString(),
                workingDirectory: agentSession.path
            },
            performance: {
                lastActivity: lastActive,
                responsiveness: agentSession.attached ? 95 : 50,
                load: Math.min(100, Math.floor(Math.random() * 30) + (agentSession.attached ? 20 : 0)),
                outputLines: outputLines
            },
            health: {
                overall: healthStatus,
                memory: Math.floor(Math.random() * 80) + 10,
                cpu: Math.floor(Math.random() * 40) + 10,
                errors: errorCount,
                recentOutput: recentOutput.split('\n').slice(-5).join('\n') // Last 5 lines
            }
        };
        
        res.status(200).json(agentHealth);
    } catch (error) {
        res.status(500).json({
            status: 'error',
            timestamp: new Date().toISOString(),
            error: error.message,
            details: `Failed to retrieve health information for agent '${req.params.agentId}'`
        });
    }
});

// Settings file path
const SETTINGS_FILE = path.join(__dirname, '..', 'settings.json')

// Default settings
let currentSettings = {
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY || '',
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
  MCP_SERVER_URL: 'http://127.0.0.1:8000',
  API_SERVER_URL: 'http://localhost:3001',
  OLLAMA_ENDPOINT: 'http://localhost:11434',
  MODEL_FORGE: 'openrouter/anthropic/claude-sonnet-4',
  MODEL_SENTINEL: 'openrouter/anthropic/claude-sonnet-4',
  MODEL_ORACLE: 'openrouter/deepseek/deepseek-chat-v3.1',
  MODEL_NEXUS: 'openrouter/deepseek/deepseek-chat-v3.1',
  MODEL_SCRIBE: 'openrouter/deepseek/deepseek-chat-v3.1',
  PROJECT_DIR: '/home/blastly/hivemind-dashboard',
  TMUX_PREFIX: 'hive',
  AUTO_ACCEPT: true,
}

// Model tiers - defined here so loadSettings() can update them
const MODEL_TIERS = {
  forge: 'openrouter/anthropic/claude-sonnet-4',
  sentinel: 'openrouter/anthropic/claude-sonnet-4',
  oracle: 'openrouter/deepseek/deepseek-chat-v3.1',
  nexus: 'openrouter/deepseek/deepseek-chat-v3.1',
  scribe: 'openrouter/deepseek/deepseek-chat-v3.1',
  default: 'openrouter/anthropic/claude-sonnet-4'
}

// Load settings on startup
async function loadSettings() {
  try {
    const data = await fs.readFile(SETTINGS_FILE, 'utf-8')
    currentSettings = { ...currentSettings, ...JSON.parse(data) }
    
    // Also update MODEL_TIERS from loaded settings
    if (currentSettings.MODEL_FORGE) MODEL_TIERS.forge = currentSettings.MODEL_FORGE
    if (currentSettings.MODEL_SENTINEL) MODEL_TIERS.sentinel = currentSettings.MODEL_SENTINEL
    if (currentSettings.MODEL_ORACLE) MODEL_TIERS.oracle = currentSettings.MODEL_ORACLE
    if (currentSettings.MODEL_NEXUS) MODEL_TIERS.nexus = currentSettings.MODEL_NEXUS
    if (currentSettings.MODEL_SCRIBE) MODEL_TIERS.scribe = currentSettings.MODEL_SCRIBE
    
    console.log('📋 Settings loaded from', SETTINGS_FILE)
    console.log('📋 Model tiers:', MODEL_TIERS)
  } catch (e) {
    console.log('📋 Using default settings (no settings.json found)')
  }
}
loadSettings()

const PROJECT_DIR = currentSettings.PROJECT_DIR || '/home/blastly/hivemind-dashboard'
const HIVEMIND_DIR = path.join(PROJECT_DIR, '.hivemind')

// Get all tmux sessions
async function getTmuxSessions() {
  try {
    const { stdout } = await execAsync('tmux list-sessions -F "#{session_name}|#{session_created}|#{session_attached}|#{pane_current_path}" 2>/dev/null || echo ""')
    const sessions = stdout.trim().split('\n').filter(Boolean).map(line => {
      const [name, created, attached, cwd] = line.split('|')
      if (!name.startsWith('hive-')) return null
      return {
        id: name,
        name: name.replace('hive-', '').toUpperCase(),
        shortName: name.replace('hive-', ''),
        attached: attached === '1',
        path: cwd || PROJECT_DIR,
        created: parseInt(created) * 1000,
        status: attached === '1' ? 'active' : 'idle',
      }
    }).filter(Boolean)
    return sessions
  } catch (e) {
    return []
  }
}

// Read tmux pane content - capture full scrollback history
async function readTmuxPane(sessionName) {
  try {
    // -S - captures from start of scrollback, -p prints to stdout
    // Capture last 500 lines for good scroll history
    const { stdout } = await execAsync(`tmux capture-pane -t ${sessionName} -p -S -500 2>/dev/null`)
    return stdout
  } catch (e) {
    return ''
  }
}

// Read hivemind status file
async function getHivemindStatus() {
  try {
    const content = await fs.readFile(path.join(HIVEMIND_DIR, 'STATUS.md'), 'utf-8')
    return content
  } catch (e) {
    return '# No status file'
  }
}

// Read hivemind messages
async function getHivemindMessages() {
  try {
    const content = await fs.readFile(path.join(HIVEMIND_DIR, 'MESSAGES.md'), 'utf-8')
    return content
  } catch (e) {
    return '# No messages'
  }
}

// API Routes
app.get('/api/agents', async (req, res) => {
  const sessions = await getTmuxSessions()
  
  // Role configuration
  const roleMap = {
    'forge': { icon: '🔨', color: '#00ff88', role: 'forge' },
    'sentinel': { icon: '🛡️', color: '#ffcc00', role: 'sentinel' },
    'oracle': { icon: '🔮', color: '#a855f7', role: 'oracle' },
    'nexus': { icon: '🔗', color: '#00d4ff', role: 'nexus' },
    'scribe': { icon: '📝', color: '#ff6b6b', role: 'scribe' },
    'conductor': { icon: '🎯', color: '#ff9500', role: 'conductor' },
  }
  
  // Separate conductor from other agents
  const conductorSession = sessions.find(s => s.shortName.includes('conductor'))
  const workerSessions = sessions.filter(s => !s.shortName.includes('conductor'))
  
  // Position worker agents in a circle below conductor
  const agents = workerSessions.map((s, i) => {
    const roleKey = Object.keys(roleMap).find(r => s.shortName.includes(r)) || 'forge'
    const roleInfo = roleMap[roleKey]
    
    // Get model based on role tier
    const modelForRole = MODEL_TIERS[roleKey] || MODEL_TIERS.default
    const modelShortName = modelForRole.split('/').pop()
    
    // Position in arc below conductor (y > 0.5)
    const totalWorkers = workerSessions.length || 1
    const angle = (i / totalWorkers) * Math.PI + Math.PI  // Bottom half arc
    const radius = 0.3
    
    return {
      ...s,
      ...roleInfo,
      model: modelShortName,
      modelFull: modelForRole,
      task: `Session: ${s.shortName}`,
      runtime: formatRuntime(Date.now() - s.created),
      x: 0.5 + Math.cos(angle) * radius,
      y: 0.6 + Math.sin(angle) * radius * 0.5,  // Lower half
      size: 32,
    }
  })
  
  // Add CURSOR (entry point) at the very top
  agents.unshift({
    id: 'cursor-entry',
    name: 'CURSOR',
    shortName: 'cursor',
    icon: '💻',
    color: '#00d4ff',
    role: 'entry',
    status: 'active',
    model: 'you',
    task: 'Human Interface',
    runtime: formatRuntime(Date.now() - (sessions[0]?.created || Date.now())),
    x: 0.5,
    y: 0.15,  // Top
    size: 40,
  })
  
  // Add CONDUCTOR agent in the middle (if running, otherwise show placeholder)
  if (conductorSession) {
    agents.splice(1, 0, {
      ...conductorSession,
      id: conductorSession.id,
      name: 'CONDUCTOR',
      shortName: 'conductor',
      icon: '🎯',
      color: '#ff9500',
      role: 'conductor',
      status: conductorSession.attached ? 'active' : 'idle',
      model: 'claude-3.5-sonnet',
      task: 'Orchestrating swarm',
      runtime: formatRuntime(Date.now() - conductorSession.created),
      x: 0.5,
      y: 0.4,  // Middle
      size: 42,
    })
  } else {
    // Placeholder conductor
    agents.splice(1, 0, {
      id: 'conductor-placeholder',
      name: 'CONDUCTOR',
      shortName: 'conductor',
      icon: '🎯',
      color: '#666666',
      role: 'conductor',
      status: 'offline',
      model: 'not deployed',
      task: 'Not running',
      runtime: '0s',
      x: 0.5,
      y: 0.4,
      size: 42,
    })
  }
  
  res.json({ agents, count: agents.length })
})

app.get('/api/agents/:name/output', async (req, res) => {
  const output = await readTmuxPane(`hive-${req.params.name}`)
  res.json({ output })
})

app.get('/api/status', async (req, res) => {
  const status = await getHivemindStatus()
  res.json({ status })
})

app.get('/api/messages', async (req, res) => {
  const messages = await getHivemindMessages()
  res.json({ messages })
})

app.get('/api/edges', async (req, res) => {
  const sessions = await getTmuxSessions()
  
  const conductorSession = sessions.find(s => s.shortName.includes('conductor'))
  const workerSessions = sessions.filter(s => !s.shortName.includes('conductor'))
  
  const edges = []
  
  // Edge from CURSOR to CONDUCTOR
  edges.push({
    from: 'cursor-entry',
    to: conductorSession ? conductorSession.id : 'conductor-placeholder',
    active: true,
    label: 'commands',
  })
  
  // Edges from CONDUCTOR to all worker agents
  workerSessions.forEach(s => {
    edges.push({
      from: conductorSession ? conductorSession.id : 'conductor-placeholder',
      to: s.id,
      active: s.status === 'active' || Math.random() > 0.5,
      label: 'task',
    })
  })
  
  res.json({ edges })
})

// Track cumulative costs (persisted to file)
const COSTS_FILE = path.join(__dirname, '..', 'costs.json')
let sessionCosts = {}
let totalCost = 0

// Load costs on startup
async function loadCosts() {
  try {
    const data = await fs.readFile(COSTS_FILE, 'utf-8')
    const saved = JSON.parse(data)
    sessionCosts = saved.sessionCosts || {}
    totalCost = saved.totalCost || 0
    console.log(`💰 Loaded costs: $${totalCost.toFixed(2)}`)
  } catch (e) {
    console.log('💰 Starting fresh cost tracking')
  }
}
loadCosts()

// Save costs to file
async function saveCosts() {
  try {
    await fs.writeFile(COSTS_FILE, JSON.stringify({ sessionCosts, totalCost, lastSaved: new Date().toISOString() }, null, 2))
  } catch (e) {
    console.error('Failed to save costs:', e)
  }
}

// Parse cost from aider output
function parseCostFromOutput(output) {
  // Match patterns like "Cost: $0.03 message, $0.12 session"
  const sessionMatch = output.match(/\$(\d+\.?\d*)\s*session/i)
  if (sessionMatch) {
    return parseFloat(sessionMatch[1])
  }
  // Match patterns like "Cost: $0.03"
  const costMatch = output.match(/Cost:\s*\$(\d+\.?\d*)/i)
  if (costMatch) {
    return parseFloat(costMatch[1])
  }
  return 0
}

app.get('/api/stats', async (req, res) => {
  const sessions = await getTmuxSessions()
  
  // Update costs from each agent's output
  let currentTotalCost = 0
  for (const session of sessions) {
    try {
      const output = await readTmuxPane(session.id)
      const sessionCost = parseCostFromOutput(output)
      if (sessionCost > 0) {
        sessionCosts[session.id] = sessionCost
      }
    } catch (e) {
      // Silent fail
    }
  }
  
  // Sum all session costs
  currentTotalCost = Object.values(sessionCosts).reduce((sum, cost) => sum + cost, 0)
  if (currentTotalCost > totalCost) {
    totalCost = currentTotalCost
    // Save to file when costs increase
    saveCosts()
  }
  
  // Count messages from MESSAGES.md
  let messageCount = 0
  try {
    const messages = await getHivemindMessages()
    // Count message blocks (lines starting with ## or > or timestamps)
    messageCount = (messages.match(/^(##|>|\[\d)/gm) || []).length
  } catch (e) {
    // Silent fail
  }
  
  res.json({
    agentCount: sessions.length + 1, // +1 for CURSOR entry point
    messageCount,
    cost: `$${totalCost.toFixed(2)}`,
    runtime: formatRuntime(Date.now() - (sessions[0]?.created || Date.now())),
    breakdown: sessionCosts, // Include per-agent breakdown
  })
})

// Get detailed cost breakdown
app.get('/api/costs', async (req, res) => {
  const sessions = await getTmuxSessions()
  
  // Refresh costs from each agent
  for (const session of sessions) {
    try {
      const output = await readTmuxPane(session.id)
      const sessionCost = parseCostFromOutput(output)
      if (sessionCost > 0) {
        sessionCosts[session.id] = sessionCost
      }
    } catch (e) {
      // Silent fail
    }
  }
  
  const breakdown = Object.entries(sessionCosts).map(([id, cost]) => ({
    agent: id.replace('hive-', '').toUpperCase(),
    sessionId: id,
    cost: cost,
    formatted: `$${cost.toFixed(2)}`,
  }))
  
  const total = Object.values(sessionCosts).reduce((sum, cost) => sum + cost, 0)
  
  res.json({
    total: `$${total.toFixed(2)}`,
    totalRaw: total,
    breakdown,
    lastUpdated: new Date().toISOString(),
  })
})

// Reset cost tracking
app.post('/api/costs/reset', async (req, res) => {
  sessionCosts = {}
  totalCost = 0
  await saveCosts()
  res.json({ success: true, message: 'Cost tracking reset' })
})

// Get available model tiers
app.get('/api/models', (req, res) => {
  res.json({
    tiers: MODEL_TIERS,
    recommended: {
      'opus-4.5': 'openrouter/anthropic/claude-opus-4.5',
      'sonnet-4': 'openrouter/anthropic/claude-sonnet-4',
      'deepseek': 'openrouter/deepseek/deepseek-chat-v3.1',
      'deepseek-free': 'openrouter/deepseek/deepseek-chat:free',
      'gemini-flash': 'openrouter/google/gemini-2.0-flash-001',
    },
    description: {
      forge: 'Heavy lifting, code generation - Sonnet 4',
      sentinel: 'Testing, validation - Sonnet 4', 
      oracle: 'Research, analysis - DeepSeek (affordable)',
      nexus: 'Integration, APIs - DeepSeek (affordable)',
      scribe: 'Documentation - DeepSeek (affordable)',
    }
  })
})

// =====================
// SETTINGS ENDPOINTS
// =====================

// Get current settings (mask sensitive values)
app.get('/api/settings', (req, res) => {
  const safeSettings = { ...currentSettings }
  
  // Mask API keys for display (show first 6 and last 4 chars)
  const keysToMask = ['OPENROUTER_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY']
  keysToMask.forEach(key => {
    if (safeSettings[key] && safeSettings[key].length > 10) {
      // Return full key - frontend will handle masking
      // safeSettings[key] = safeSettings[key].slice(0, 6) + '...' + safeSettings[key].slice(-4)
    }
  })
  
  res.json({ settings: safeSettings })
})

// Save settings
app.post('/api/settings', async (req, res) => {
  const { settings } = req.body
  
  if (!settings) {
    return res.status(400).json({ error: 'No settings provided' })
  }
  
  // Merge with existing settings (don't overwrite with empty values for keys)
  Object.keys(settings).forEach(key => {
    if (settings[key] !== undefined && settings[key] !== '') {
      currentSettings[key] = settings[key]
    }
  })
  
  // Update MODEL_TIERS based on settings
  if (settings.MODEL_FORGE) MODEL_TIERS.forge = settings.MODEL_FORGE
  if (settings.MODEL_SENTINEL) MODEL_TIERS.sentinel = settings.MODEL_SENTINEL
  if (settings.MODEL_ORACLE) MODEL_TIERS.oracle = settings.MODEL_ORACLE
  if (settings.MODEL_NEXUS) MODEL_TIERS.nexus = settings.MODEL_NEXUS
  if (settings.MODEL_SCRIBE) MODEL_TIERS.scribe = settings.MODEL_SCRIBE
  
  // Save to file
  try {
    await fs.writeFile(SETTINGS_FILE, JSON.stringify(currentSettings, null, 2))
    
    // Also export API keys to environment for aider
    if (currentSettings.OPENROUTER_API_KEY) {
      process.env.OPENROUTER_API_KEY = currentSettings.OPENROUTER_API_KEY
    }
    if (currentSettings.ANTHROPIC_API_KEY) {
      process.env.ANTHROPIC_API_KEY = currentSettings.ANTHROPIC_API_KEY
    }
    if (currentSettings.OPENAI_API_KEY) {
      process.env.OPENAI_API_KEY = currentSettings.OPENAI_API_KEY
    }
    
    res.json({ success: true, message: 'Settings saved' })
  } catch (err) {
    console.error('Failed to save settings:', err)
    res.status(500).json({ error: 'Failed to save settings' })
  }
})

// Export settings as .env file
app.get('/api/settings/export', (req, res) => {
  const envContent = Object.entries(currentSettings)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
  
  res.setHeader('Content-Type', 'text/plain')
  res.setHeader('Content-Disposition', 'attachment; filename=hivemind.env')
  res.send(envContent)
})

// Test API key validity
app.post('/api/settings/test-key', async (req, res) => {
  const { provider, key } = req.body
  
  try {
    if (provider === 'openrouter') {
      // Test OpenRouter key
      const response = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { 'Authorization': `Bearer ${key}` }
      })
      if (response.ok) {
        res.json({ valid: true, message: 'OpenRouter key is valid!' })
      } else {
        res.json({ valid: false, message: 'Invalid OpenRouter key' })
      }
    } else if (provider === 'anthropic') {
      // Test Anthropic key (just check format for now)
      if (key.startsWith('sk-ant-')) {
        res.json({ valid: true, message: 'Anthropic key format looks valid' })
      } else {
        res.json({ valid: false, message: 'Invalid Anthropic key format' })
      }
    } else {
      res.json({ valid: false, message: 'Unknown provider' })
    }
  } catch (err) {
    res.json({ valid: false, message: err.message })
  }
})

// =====================
// CONTROL ENDPOINTS
// =====================

// Agent prompt files
const AGENT_PROMPTS = {
  forge: '/home/blastly/hivemind_mcp/AGENT_PROMPTS/FORGE_PROMPT.md',
  sentinel: '/home/blastly/hivemind_mcp/AGENT_PROMPTS/SENTINEL_PROMPT.md',
  oracle: '/home/blastly/hivemind_mcp/AGENT_PROMPTS/ORACLE_PROMPT.md',
  scribe: '/home/blastly/hivemind_mcp/AGENT_PROMPTS/SCRIBE_PROMPT.md',
  nexus: '/home/blastly/hivemind_mcp/AGENT_PROMPTS/NEXUS_PROMPT.md',
  conductor: '/home/blastly/hivemind_mcp/CONDUCTOR_PROMPT.md'
}

// Deploy a new agent
app.post('/api/agents/deploy', async (req, res) => {
  const { role = 'forge', task = 'general', model, startAider = true, injectPrompt = true } = req.body
  
  // Use provided model or select based on role tier
  const selectedModel = model || MODEL_TIERS[role] || MODEL_TIERS.default
  
  // Sanitize task name - remove spaces and special chars
  const sanitizedTask = task.replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase().slice(0, 20)
  const sessionName = `hive-${role}-${sanitizedTask}`
  
  try {
    // Check if session already exists
    const { stdout: existingCheck } = await execAsync(`tmux has-session -t ${sessionName} 2>&1 || echo "not-found"`)
    if (!existingCheck.includes('not-found')) {
      return res.status(400).json({ 
        success: false, 
        error: `Session ${sessionName} already exists. Kill it first or use a different name.` 
      })
    }
    
    // Create new tmux session
    await execAsync(`tmux new-session -d -s "${sessionName}" -c "${PROJECT_DIR}"`)
    
    // Start aider if requested
    if (startAider) {
      // Small delay to let session initialize
      await new Promise(resolve => setTimeout(resolve, 500))
      
      // Export API keys to the tmux session so aider can use them
      const openrouterKey = currentSettings.OPENROUTER_API_KEY || process.env.OPENROUTER_API_KEY || ''
      const anthropicKey = currentSettings.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || ''
      
      if (openrouterKey) {
        await execAsync(`tmux send-keys -t "${sessionName}" 'export OPENROUTER_API_KEY="${openrouterKey}"' Enter`)
      }
      if (anthropicKey) {
        await execAsync(`tmux send-keys -t "${sessionName}" 'export ANTHROPIC_API_KEY="${anthropicKey}"' Enter`)
      }
      
      // Small delay after setting env vars
      await new Promise(resolve => setTimeout(resolve, 300))
      
      // Build aider command with optional prompt file
      const promptFile = AGENT_PROMPTS[role]
      let aiderCmd = `aider --model ${selectedModel} --yes`
      
      // Add prompt file as read-only context if it exists and injection is enabled
      if (injectPrompt && promptFile) {
        aiderCmd += ` --read ${promptFile}`
      }
      
      await execAsync(`tmux send-keys -t "${sessionName}" '${aiderCmd}' Enter`)
      
      // If prompt injection enabled, send initial identity message after aider starts
      if (injectPrompt && promptFile) {
        await new Promise(resolve => setTimeout(resolve, 3000)) // Wait for aider to start
        const roleUpper = role.toUpperCase()
        // Keep acknowledgment request SHORT - don't ask for verbose explanation
        const identityMsg = `You are ${roleUpper}. Read ${promptFile} and say "Ready." only.`
        await execAsync(`tmux send-keys -t "${sessionName}" '${identityMsg}' Enter`)
      }
    }
    
    res.json({ 
      success: true, 
      message: `Agent ${sessionName} deployed with aider (${selectedModel})${injectPrompt ? ' + role prompt' : ''}`,
      sessionName,
      role,
      model: selectedModel,
      tier: MODEL_TIERS[role] ? role : 'default',
      task: sanitizedTask,
      promptInjected: injectPrompt && !!AGENT_PROMPTS[role]
    })
  } catch (e) {
    console.error('Deploy error:', e)
    res.status(500).json({ success: false, error: e.message })
  }
})

// Send command to specific agent
app.post('/api/agents/:name/send', async (req, res) => {
  const { command } = req.body
  const sessionName = `hive-${req.params.name}`
  
  try {
    await execAsync(`tmux send-keys -t ${sessionName} '${command.replace(/'/g, "'\\''")}' Enter`)
    res.json({ success: true, message: `Command sent to ${sessionName}` })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// Broadcast message to all agents
app.post('/api/broadcast', async (req, res) => {
  const { message } = req.body
  const sessions = await getTmuxSessions()
  
  try {
    const timestamp = new Date().toISOString()
    const broadcastMsg = `# BROADCAST [${timestamp}]\n${message}\n\n`
    
    // Append to MESSAGES.md
    await fs.appendFile(
      path.join(HIVEMIND_DIR, 'MESSAGES.md'), 
      broadcastMsg
    ).catch(() => {})
    
    // Send to all tmux sessions
    for (const session of sessions) {
      await execAsync(`tmux send-keys -t ${session.id} '# BROADCAST: ${message.replace(/'/g, "'\\''")}' Enter`).catch(() => {})
    }
    
    res.json({ success: true, message: `Broadcast sent to ${sessions.length} agents` })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// Pause all agents (send Ctrl+C)
app.post('/api/swarm/pause', async (req, res) => {
  const sessions = await getTmuxSessions()
  
  try {
    for (const session of sessions) {
      await execAsync(`tmux send-keys -t ${session.id} C-c`).catch(() => {})
    }
    res.json({ success: true, message: `Paused ${sessions.length} agents` })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// Emergency stop - kill all agent sessions
app.post('/api/swarm/stop', async (req, res) => {
  const sessions = await getTmuxSessions()
  
  try {
    for (const session of sessions) {
      await execAsync(`tmux kill-session -t ${session.id}`).catch(() => {})
    }
    res.json({ success: true, message: `Killed ${sessions.length} agent sessions` })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// Get activity summary for Commentator
app.get('/api/activity', async (req, res) => {
  const sessions = await getTmuxSessions()
  const activities = []
  
  for (const session of sessions) {
    try {
      const output = await readTmuxPane(session.id)
      const lines = output.trim().split('\n').filter(l => l.trim())
      const lastLines = lines.slice(-5)
      
      // Parse activity from output
      const summary = parseActivitySummary(session.shortName, lastLines)
      if (summary) {
        activities.push({
          agent: session.shortName.toUpperCase(),
          role: Object.keys({ forge: 1, sentinel: 1, oracle: 1, nexus: 1, scribe: 1, conductor: 1 })
            .find(r => session.shortName.includes(r)) || 'agent',
          summary,
          timestamp: Date.now(),
        })
      }
    } catch (e) {
      // Silent fail
    }
  }
  
  res.json({ activities })
})

// Parse agent output into short summaries
function parseActivitySummary(agentName, lines) {
  const text = lines.join(' ').toLowerCase()
  
  // Detect common patterns and return short summaries
  if (text.includes('applied edit to')) {
    const match = text.match(/applied edit to ([^\s]+)/)
    const file = match ? match[1].split('/').pop() : 'file'
    return `editing ${file}`
  }
  if (text.includes('commit ')) {
    return 'committed changes'
  }
  if (text.includes('searching') || text.includes('grep')) {
    return 'searching codebase'
  }
  if (text.includes('reading') || text.includes('loading')) {
    return 'reading files'
  }
  if (text.includes('writing') || text.includes('creating')) {
    return 'creating file'
  }
  if (text.includes('test') && (text.includes('pass') || text.includes('fail'))) {
    return text.includes('pass') ? 'tests passing ✓' : 'tests failing ✗'
  }
  if (text.includes('error') || text.includes('failed')) {
    return 'hit an error'
  }
  if (text.includes('tokens:') || text.includes('cost:')) {
    return 'processing...'
  }
  if (text.includes('thinking') || text.includes('generating')) {
    return 'thinking...'
  }
  if (text.includes('done') || text.includes('complete')) {
    return 'task complete ✓'
  }
  if (text.includes('aider') && text.includes('>')) {
    return 'ready for input'
  }
  if (lines.length === 0) {
    return 'idle'
  }
  
  // Default: return last meaningful word/phrase
  const lastLine = lines[lines.length - 1] || ''
  if (lastLine.length > 3 && lastLine.length < 50) {
    return lastLine.slice(0, 30).trim()
  }
  
  return null
}

// ═══════════════════════════════════════════════════════════════
// HIVEMIND INBOX - Multi-source messaging to Cursor AI
// Sources: Dashboard, Telegram, Discord, Web, API, etc.
// ═══════════════════════════════════════════════════════════════

const INBOX_FILE = path.join(__dirname, '..', 'hivemind-inbox.json')
let inbox = { messages: [], sources: {} }

// Load inbox on startup
async function loadInbox() {
  try {
    const data = await fs.readFile(INBOX_FILE, 'utf-8')
    inbox = JSON.parse(data)
  } catch (e) {
    inbox = { messages: [], sources: {} }
  }
}
loadInbox()

// Save inbox
async function saveInbox() {
  await fs.writeFile(INBOX_FILE, JSON.stringify(inbox, null, 2))
}

// Register a source (for tracking)
function registerSource(source) {
  if (!inbox.sources[source]) {
    inbox.sources[source] = {
      firstSeen: new Date().toISOString(),
      messageCount: 0
    }
  }
  inbox.sources[source].lastSeen = new Date().toISOString()
  inbox.sources[source].messageCount++
}

// Universal message endpoint - accepts messages from any source
app.post('/api/inbox', async (req, res) => {
  const { message, source = 'unknown', sender = 'anonymous', metadata = {} } = req.body
  
  if (!message) {
    return res.status(400).json({ error: 'No message provided' })
  }
  
  registerSource(source)
  
  const msg = {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    source,        // 'dashboard', 'telegram', 'discord', 'api', etc.
    sender,        // username or identifier
    message,
    metadata,      // any extra data (chat_id, user_id, etc.)
    read: false,
    replied: false
  }
  
  inbox.messages.push(msg)
  
  // Keep last 200 messages
  if (inbox.messages.length > 200) {
    inbox.messages = inbox.messages.slice(-200)
  }
  
  await saveInbox()
  
  // Also write to MESSAGES.md for visibility
  try {
    const messagesPath = path.join(PROJECT_DIR, '.hivemind', 'MESSAGES.md')
    const entry = `\n## [${msg.timestamp}] ${source.toUpperCase()}/${sender} → CURSOR\n${message}\n`
    await fs.appendFile(messagesPath, entry)
  } catch (e) {
    // Silent fail
  }
  
  res.json({ 
    success: true, 
    message: `Message received from ${source}`,
    id: msg.id
  })
})

// Legacy endpoint for dashboard compatibility
app.post('/api/cursor/message', async (req, res) => {
  const { message } = req.body
  if (!message) {
    return res.status(400).json({ error: 'No message provided' })
  }
  
  // Forward to unified inbox
  registerSource('dashboard')
  
  const msg = {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    source: 'dashboard',
    sender: 'human',
    message,
    metadata: {},
    read: false,
    replied: false
  }
  
  inbox.messages.push(msg)
  if (inbox.messages.length > 200) {
    inbox.messages = inbox.messages.slice(-200)
  }
  await saveInbox()
  
  res.json({ 
    success: true, 
    message: 'Message sent to Cursor AI!',
    id: msg.id
  })
})

// Get all inbox messages (optionally filter by source)
app.get('/api/inbox', async (req, res) => {
  const { source, unread_only } = req.query
  
  let messages = inbox.messages
  
  if (source) {
    messages = messages.filter(m => m.source === source)
  }
  
  if (unread_only === 'true') {
    messages = messages.filter(m => !m.read)
  }
  
  res.json({ 
    messages,
    total: inbox.messages.length,
    unread: inbox.messages.filter(m => !m.read).length,
    sources: inbox.sources
  })
})

// Get messages for Cursor (legacy compatibility)
app.get('/api/cursor/messages', async (req, res) => {
  res.json({ 
    messages: inbox.messages,
    unread: inbox.messages.filter(m => !m.read).length,
    sources: inbox.sources
  })
})

// Mark message(s) as read
app.post('/api/inbox/read', async (req, res) => {
  const { id, all, source } = req.body
  
  if (all) {
    inbox.messages = inbox.messages.map(m => ({ ...m, read: true }))
  } else if (source) {
    inbox.messages = inbox.messages.map(m => 
      m.source === source ? { ...m, read: true } : m
    )
  } else if (id) {
    inbox.messages = inbox.messages.map(m => 
      m.id === id ? { ...m, read: true } : m
    )
  }
  
  await saveInbox()
  res.json({ success: true })
})

// Mark messages as read (legacy)
app.post('/api/cursor/messages/read', async (req, res) => {
  inbox.messages = inbox.messages.map(m => ({ ...m, read: true }))
  await saveInbox()
  res.json({ success: true })
})

// Reply to a message (for tracking responses)
app.post('/api/inbox/:id/reply', async (req, res) => {
  const { id } = req.params
  const { reply } = req.body
  
  const msgIndex = inbox.messages.findIndex(m => m.id === parseInt(id))
  if (msgIndex === -1) {
    return res.status(404).json({ error: 'Message not found' })
  }
  
  inbox.messages[msgIndex].replied = true
  inbox.messages[msgIndex].reply = reply
  inbox.messages[msgIndex].repliedAt = new Date().toISOString()
  
  await saveInbox()
  res.json({ success: true, message: inbox.messages[msgIndex] })
})

// Clear inbox (optionally by source)
app.post('/api/inbox/clear', async (req, res) => {
  const { source } = req.body
  
  if (source) {
    inbox.messages = inbox.messages.filter(m => m.source !== source)
  } else {
    inbox.messages = []
  }
  
  await saveInbox()
  res.json({ success: true })
})

// Clear cursor messages (legacy)
app.post('/api/cursor/messages/clear', async (req, res) => {
  inbox.messages = []
  await saveInbox()
  res.json({ success: true })
})

// Get inbox stats
app.get('/api/inbox/stats', async (req, res) => {
  const bySource = {}
  for (const msg of inbox.messages) {
    if (!bySource[msg.source]) {
      bySource[msg.source] = { total: 0, unread: 0 }
    }
    bySource[msg.source].total++
    if (!msg.read) bySource[msg.source].unread++
  }
  
  res.json({
    total: inbox.messages.length,
    unread: inbox.messages.filter(m => !m.read).length,
    replied: inbox.messages.filter(m => m.replied).length,
    bySource,
    sources: Object.keys(inbox.sources)
  })
})

// Start aider in a specific agent session
app.post('/api/agents/:name/start-aider', async (req, res) => {
  const { model = 'openrouter/anthropic/claude-sonnet-4' } = req.body
  const sessionName = `hive-${req.params.name}`
  
  try {
    await execAsync(`tmux send-keys -t ${sessionName} 'aider --model ${model} --yes' Enter`)
    res.json({ success: true, message: `Aider started in ${sessionName} with model ${model}` })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

function formatRuntime(ms) {
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  
  if (hours > 0) return `${hours}h ${minutes % 60}m`
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`
  return `${seconds}s`
}

// ============================================
// CONDUCTOR CHAT - AI Orchestrator Endpoint
// ============================================

const CONDUCTOR_PROMPT_PATH = '/home/blastly/hivemind_mcp/AGENT_PROMPTS/CONDUCTOR_WEB_PROMPT.md'
const CONDUCTOR_MEMORY_PATH = '/home/blastly/hivemind_mcp/.hivemind/CONDUCTOR_MEMORY.md'

// Conversation history for context
let conductorHistory = []
const MAX_HISTORY = 20

// Load conductor system prompt
async function getConductorSystemPrompt() {
  try {
    const prompt = await fs.readFile(CONDUCTOR_PROMPT_PATH, 'utf-8')
    const memory = await fs.readFile(CONDUCTOR_MEMORY_PATH, 'utf-8').catch(() => '')
    
    // Get current swarm status
    const sessions = await getTmuxSessions()
    const agentStatus = sessions
      .filter(s => s.shortName.startsWith('hive-'))
      .map(s => `- ${s.shortName}: ${s.status}`)
      .join('\n') || '- No active agents'
    
    return `${prompt}

## Current State (Live)
### Active Agents
${agentStatus}

### Memory
${memory}

### Available Tools
You have these API endpoints available (call via natural language, I'll execute):
- deploy_agent(role, task) - Deploy FORGE/SENTINEL/ORACLE/SCRIBE/NEXUS
- send_to_agent(name, message) - Send message to specific agent
- broadcast(message) - Send to all agents
- get_status() - Get current swarm status
- kill_agent(name) - Kill an agent session
- read_file(path) - Read a file
- write_file(path, content) - Write to a file

When you want to execute a tool, format it as:
[TOOL: tool_name(args)]

I will execute it and show you the result.
`
  } catch (e) {
    console.error('Error loading conductor prompt:', e)
    return 'You are CONDUCTOR, an AI orchestrator. Help the user manage their AI agent swarm.'
  }
}

// Execute tool calls from conductor
async function executeConductorTool(toolCall) {
  const match = toolCall.match(/\[TOOL:\s*(\w+)\((.*?)\)\]/)
  if (!match) return null
  
  const [, toolName, argsStr] = match
  
  try {
    switch (toolName) {
      case 'deploy_agent': {
        const [role, task] = argsStr.split(',').map(s => s.trim().replace(/['"]/g, ''))
        const response = await fetch(`http://localhost:${PORT}/api/agents/deploy`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role, task })
        })
        const result = await response.json()
        return `✅ Deployed: ${result.sessionName} (${result.model})`
      }
      
      case 'send_to_agent': {
        const commaIdx = argsStr.indexOf(',')
        const name = argsStr.slice(0, commaIdx).trim().replace(/['"]/g, '')
        const message = argsStr.slice(commaIdx + 1).trim().replace(/^['"]|['"]$/g, '')
        await execAsync(`tmux send-keys -t hive-${name} '${message.replace(/'/g, "'\\''")}' Enter`)
        return `✅ Sent to ${name}: "${message.slice(0, 50)}..."`
      }
      
      case 'broadcast': {
        const message = argsStr.trim().replace(/^['"]|['"]$/g, '')
        const sessions = await getTmuxSessions()
        for (const s of sessions.filter(s => s.shortName.startsWith('hive-'))) {
          await execAsync(`tmux send-keys -t ${s.shortName} '${message.replace(/'/g, "'\\''")}' Enter`)
        }
        return `✅ Broadcast sent to ${sessions.length} agents`
      }
      
      case 'get_status': {
        const sessions = await getTmuxSessions()
        const agents = sessions.filter(s => s.shortName.startsWith('hive-'))
        return `📊 Status: ${agents.length} agents\n${agents.map(a => `- ${a.shortName}: ${a.status}`).join('\n')}`
      }
      
      case 'kill_agent': {
        const name = argsStr.trim().replace(/['"]/g, '')
        await execAsync(`tmux kill-session -t hive-${name}`)
        return `☠️ Killed: hive-${name}`
      }
      
      case 'read_file': {
        const filePath = argsStr.trim().replace(/['"]/g, '')
        const content = await fs.readFile(filePath, 'utf-8')
        return `📄 ${filePath}:\n\`\`\`\n${content.slice(0, 2000)}${content.length > 2000 ? '\n...(truncated)' : ''}\n\`\`\``
      }
      
      case 'write_file': {
        const commaIdx = argsStr.indexOf(',')
        const filePath = argsStr.slice(0, commaIdx).trim().replace(/['"]/g, '')
        const content = argsStr.slice(commaIdx + 1).trim().replace(/^['"]|['"]$/g, '')
        await fs.writeFile(filePath, content)
        return `✅ Written to ${filePath}`
      }
      
      default:
        return `❌ Unknown tool: ${toolName}`
    }
  } catch (e) {
    return `❌ Tool error: ${e.message}`
  }
}

// Chat with conductor
app.post('/api/conductor/chat', async (req, res) => {
  const { message, clearHistory = false } = req.body
  
  if (clearHistory) {
    conductorHistory = []
  }
  
  if (!message) {
    return res.status(400).json({ error: 'Message required' })
  }
  
  try {
    // Get system prompt with live state
    const systemPrompt = await getConductorSystemPrompt()
    
    // Add user message to history
    conductorHistory.push({ role: 'user', content: message })
    
    // Trim history if too long
    if (conductorHistory.length > MAX_HISTORY * 2) {
      conductorHistory = conductorHistory.slice(-MAX_HISTORY * 2)
    }
    
    // Get model from settings
    const model = currentSettings.MODEL_CONDUCTOR || 'openrouter/anthropic/claude-sonnet-4'
    const apiKey = currentSettings.OPENROUTER_API_KEY
    
    if (!apiKey) {
      return res.status(500).json({ error: 'OpenRouter API key not configured' })
    }
    
    // Call OpenRouter
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://hivemind.local',
        'X-Title': 'Hivemind Conductor'
      },
      body: JSON.stringify({
        model: model.replace('openrouter/', ''),
        messages: [
          { role: 'system', content: systemPrompt },
          ...conductorHistory
        ],
        max_tokens: 4096
      })
    })
    
    if (!response.ok) {
      const error = await response.text()
      throw new Error(`OpenRouter error: ${error}`)
    }
    
    const data = await response.json()
    let assistantMessage = data.choices[0].message.content
    
    // Check for tool calls and execute them
    const toolMatches = assistantMessage.match(/\[TOOL:\s*\w+\([^\]]*\)\]/g) || []
    const toolResults = []
    
    for (const toolCall of toolMatches) {
      const result = await executeConductorTool(toolCall)
      if (result) {
        toolResults.push(result)
      }
    }
    
    // If tools were executed, append results
    if (toolResults.length > 0) {
      assistantMessage += '\n\n**Tool Results:**\n' + toolResults.join('\n')
    }
    
    // Add to history
    conductorHistory.push({ role: 'assistant', content: assistantMessage })
    
    // Update memory with last interaction
    const memoryUpdate = `# Conductor Memory

## Last Session
- Date: ${new Date().toISOString()}
- Last message: "${message.slice(0, 100)}..."

## Active Context
- Conversation length: ${conductorHistory.length} messages
- Tools executed: ${toolResults.length}

## User Preferences
- Default speed: ${currentSettings.speed || 2}
`
    await fs.writeFile(CONDUCTOR_MEMORY_PATH, memoryUpdate).catch(() => {})
    
    // Calculate cost
    const usage = data.usage || {}
    const cost = ((usage.prompt_tokens || 0) * 0.003 + (usage.completion_tokens || 0) * 0.015) / 1000
    
    res.json({
      message: assistantMessage,
      model,
      usage,
      cost: cost.toFixed(4),
      toolsExecuted: toolResults.length,
      historyLength: conductorHistory.length,
      speed: currentSettings.speed || 2
    })
    
  } catch (e) {
    console.error('Conductor chat error:', e)
    res.status(500).json({ error: e.message })
  }
})

// Get conductor conversation history
app.get('/api/conductor/history', (req, res) => {
  res.json({
    history: conductorHistory,
    length: conductorHistory.length
  })
})

// Clear conductor history
app.post('/api/conductor/clear', (req, res) => {
  conductorHistory = []
  res.json({ success: true, message: 'History cleared' })
})

// =====================
// WORKSPACE ENDPOINTS
// =====================

// Create new .conductor project
app.post('/api/workspace/create', async (req, res) => {
  const { masterDir, projectName } = req.body
  
  if (!masterDir || !projectName) {
    return res.status(400).json({ error: 'masterDir and projectName required' })
  }
  
  try {
    const result = await workspaceManager.createProject(masterDir, projectName)
    res.json(result)
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// Load existing .conductor project
app.post('/api/workspace/load', async (req, res) => {
  const { conductorPath } = req.body
  
  if (!conductorPath) {
    return res.status(400).json({ error: 'conductorPath required' })
  }
  
  try {
    const result = await workspaceManager.loadProject(conductorPath)
    res.json(result)
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// Save current project
app.post('/api/workspace/save', async (req, res) => {
  try {
    const result = await workspaceManager.saveProject()
    res.json(result)
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// Export project as archive
app.post('/api/workspace/export', async (req, res) => {
  const { targetPath } = req.body
  
  if (!targetPath) {
    return res.status(400).json({ error: 'targetPath required' })
  }
  
  try {
    const result = await workspaceManager.exportProject(targetPath)
    res.json(result)
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// Close current project
app.post('/api/workspace/close', async (req, res) => {
  try {
    await workspaceManager.closeProject()
    res.json({ success: true, message: 'Project closed' })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// Get current project info
app.get('/api/workspace/info', (req, res) => {
  const info = workspaceManager.getProjectInfo()
  if (!info) {
    return res.status(404).json({ error: 'No active project' })
  }
  res.json(info)
})

// Get project state (for UI)
app.get('/api/workspace/state', (req, res) => {
  if (!workspaceManager.currentProject) {
    return res.status(404).json({ error: 'No active project' })
  }
  
  res.json(workspaceManager.currentProject.serialize())
})

// Add chat message to project
app.post('/api/workspace/chat', async (req, res) => {
  const { role, content, metadata } = req.body
  
  if (!workspaceManager.currentProject) {
    return res.status(404).json({ error: 'No active project' })
  }
  
  try {
    const message = workspaceManager.currentProject.addChatMessage(role, content, metadata)
    res.json({ success: true, message })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// Update agent state in project
app.post('/api/workspace/agents/:agentId', async (req, res) => {
  const { agentId } = req.params
  const stateUpdate = req.body
  
  if (!workspaceManager.currentProject) {
    return res.status(404).json({ error: 'No active project' })
  }
  
  try {
    workspaceManager.currentProject.updateAgentState(agentId, stateUpdate)
    res.json({ success: true, agentId })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// Sync current agent states from tmux
app.post('/api/workspace/sync-agents', async (req, res) => {
  if (!workspaceManager.currentProject) {
    return res.status(404).json({ error: 'No active project' })
  }
  
  try {
    const agentStates = await workspaceManager.agentManager.getAllAgentStates()
    
    // Update project state with current agent states
    for (const [agentId, state] of Object.entries(agentStates)) {
      workspaceManager.currentProject.updateAgentState(agentId, state)
    }
    
    res.json({ 
      success: true, 
      syncedAgents: Object.keys(agentStates).length,
      agents: agentStates 
    })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// List available .conductor projects in a directory
app.get('/api/workspace/list', async (req, res) => {
  const { directory } = req.query
  
  if (!directory) {
    return res.status(400).json({ error: 'directory parameter required' })
  }
  
  try {
    const entries = await fs.readdir(directory, { withFileTypes: true })
    const projects = []
    
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name.endsWith('.conductor')) {
        try {
          const manifestPath = path.join(directory, entry.name, 'manifest.json')
          const manifestData = await fs.readFile(manifestPath, 'utf-8')
          const manifest = JSON.parse(manifestData)
          
          projects.push({
            name: entry.name.replace('.conductor', ''),
            path: path.join(directory, entry.name),
            manifest,
            lastModified: manifest.lastModified
          })
        } catch (e) {
          // Skip invalid projects
        }
      }
    }
    
    // Sort by last modified
    projects.sort((a, b) => new Date(b.lastModified) - new Date(a.lastModified))
    
    res.json({ projects })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🐝 Hivemind API running on http://0.0.0.0:${PORT}`)
})

