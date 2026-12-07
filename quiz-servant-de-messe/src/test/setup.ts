import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// jsdom n'implémente pas le défilement : on le remplace par une fonction vide
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
