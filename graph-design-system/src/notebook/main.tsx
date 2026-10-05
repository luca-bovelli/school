import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { NotebookApp } from './NotebookApp'
import { NotebookController } from './NotebookController'
const controller = new NotebookController()
Object.defineProperty(window, 'notebookDebug', { value: controller, configurable: true })
createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <NotebookApp controller={controller} />
  </MotionConfig>,
)
