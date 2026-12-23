import { createRoot } from 'react-dom/client'
import { connect } from './api'
import { App } from './App'
import './app.css'

await connect()
createRoot(document.getElementById('root')!).render(<App />)
