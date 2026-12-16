FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openjdk-17-jre-headless \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g firebase-tools@14.26.0

WORKDIR /srv
COPY firebase.json .firebaserc storage.rules ./
RUN mkdir -p /data

ENV JAVA_TOOL_OPTIONS="-Xmx192m -XX:MaxMetaspaceSize=96m -XX:+UseSerialGC"

EXPOSE 9099 9199
CMD ["firebase", "emulators:start", "--only", "auth,storage", "--project", "hr-challenge-hr", "--import=/data", "--export-on-exit=/data"]
