import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import AgentDemo from './agent/AgentDemo.tsx'

// Add ?view=agent to the address to open the agent demo. Nothing links to it yet.
const isAgentDemo = new URLSearchParams(location.search).get('view') === 'agent'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAgentDemo ? <AgentDemo /> : <App />}
  </StrictMode>,
)
