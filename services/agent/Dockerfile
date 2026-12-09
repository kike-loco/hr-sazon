FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/screening packages/screening
COPY services/agent services/agent
COPY apps/web/package.json apps/web/package.json
RUN npm ci --omit=dev
ENV PORT=4111
EXPOSE 4111
CMD ["npm", "run", "start", "-w", "@sazon/agent"]
