FROM node:20-slim

# Install ffmpeg for JSMpeg driving-mode stream bridge (YouTube resolved natively via youtubei.js)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .

EXPOSE 3000
CMD ["node", "server.js"]
