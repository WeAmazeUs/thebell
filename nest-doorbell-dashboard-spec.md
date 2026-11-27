# NestDoorbell Dashboard

## Project Overview

Build a self-hosted web application called **NestDoorbell Dashboard** for personal home use.

### Goal

Create a responsive web application that integrates with a Google Nest Doorbell through the Google Smart Device Management (SDM) API.

The application should allow me to:

1. View a live video feed from the Nest Doorbell on demand.
2. Receive near real-time notifications when the doorbell button is pressed.
3. Automatically display a live video popup when a doorbell ring event occurs.
4. Run entirely for personal use on my home network.
5. Be deployable using Docker Compose.

## Role and Expectations

Act as a senior full-stack architect and engineer.

Build production-quality code with clean architecture, TypeScript, strong typing, testing, logging, security best practices, and Dockerized deployment.

## Tech Stack

### Frontend
- React
- TypeScript
- Vite
- Material UI
- Socket.io Client

### Backend
- Node.js
- Express
- TypeScript
- Socket.io
- SQLite
- Prisma ORM

## Features

### Dashboard
- Camera status
- Last doorbell event timestamp
- Connection status
- Live stream button
- Event log

### Live Video
- Open via button click
- Automatically open on doorbell ring
- Fullscreen support
- Auto reconnect

### Notifications
- Browser notifications
- Audible chime
- Mute/unmute

### Nest Integration
- Google SDM API
- OAuth2
- Token refresh
- Device discovery
- Doorbell events
- Motion events
- Person detection
- WebRTC streaming

### Database
SQLite with event history storage.

### Security
- JWT authentication
- bcrypt password hashing
- Rate limiting
- Helmet
- HTTPS-ready configuration

### Docker
Provide Dockerfiles and docker-compose.yml.

## Deliverables
- Complete project structure
- Frontend code
- Backend code
- Prisma configuration
- Docker setup
- README.md
- .env.example
- Deployment instructions

## Environment Variables
```env
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_PROJECT_ID=
JWT_SECRET=
```

## Important
If Google SDM API limitations prevent implementation of a capability, clearly document the limitation and provide abstraction layers for future support.
