# ============================================================
# TalentBridge Staffing - Dockerfile
# Multi-stage production build
# ============================================================

# ── Stage 1: Build ──
FROM node:20-alpine AS builder

WORKDIR /app

# Install build dependencies for native modules
RUN apk add --no-cache python3 make g++

COPY backend/package*.json ./
RUN npm ci --only=production

# ── Stage 2: Production ──
FROM node:20-alpine AS production

# Security: non-root user
RUN addgroup -g 1001 -S nodejs && adduser -S talentbridge -u 1001

WORKDIR /app

# Copy production node_modules from builder
COPY --from=builder /app/node_modules ./node_modules

# Copy application code
COPY backend/src ./src
COPY backend/.env.example .env.example

# Create necessary directories
RUN mkdir -p uploads/resumes uploads/documents data && \
    chown -R talentbridge:nodejs /app

# Switch to non-root user
USER talentbridge

# Expose port
EXPOSE 5000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD node -e "require('http').get('http://localhost:5000/health', r => r.statusCode === 200 ? process.exit(0) : process.exit(1)).on('error', () => process.exit(1))"

# Start
CMD ["node", "src/server.js"]
