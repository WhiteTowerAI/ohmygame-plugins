---
name: react-three-fiber-game
description: Build and modify React-hosted 3D browser games with React Three Fiber, ref-driven frame loops, physics, and coordinated DOM UI.
---

# React Three Fiber Game

Use React Three Fiber only when React already hosts the project or shared React UI composition is required; otherwise prefer plain Three.js.

- **Frame loop vs React state**: Keep simulation outside render components and drive per-frame mutations through refs or focused stores (`useFrame`), reserving React state for coarse UI/phase transitions.
- **UI & ecosystem**: Render HUD, menus, and settings in normal DOM trees while gating camera/canvas input under active overlays. Add pmndrs packages (`@react-three/drei`, `@react-three/rapier`, `@react-three/postprocessing`) only when required by gameplay.
- **Lifecycle**: Clean up subscriptions and imperative resources on unmount, handle iframe resize and Suspense loading states cleanly, and verify with [Game Playtest](../game-playtest/SKILL.md).
