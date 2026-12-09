FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openjdk-17-jre-headless \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g firebase-tools@14.26.0

WORKDIR /srv
COPY firebase.json .firebaserc ./

ENV JAVA_TOOL_OPTIONS="-Xmx128m -XX:MaxMetaspaceSize=64m -XX:+UseSerialGC"

EXPOSE 9099
CMD ["firebase", "emulators:start", "--only", "auth", "--project", "hr-challenge-hr"]
