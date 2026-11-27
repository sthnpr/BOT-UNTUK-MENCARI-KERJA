FROM node:22-slim

WORKDIR /app

# Install root & client dependencies
COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY client/package.json client/package-lock.json* ./client/
RUN npm --prefix client install

# Copy source and build production frontend
COPY . .
RUN npm run build

# Persist SQLite DB, uploaded CVs, and generated ATS PDFs
VOLUME ["/app/data"]

ENV NODE_ENV=production
ENV PORT=3001

EXPOSE 3001

CMD ["node", "server/index.js"]
