FROM eclipse-temurin:21-jdk-jammy AS java-builder

WORKDIR /build
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY java-bridge/src ./java-bridge/src

RUN mkdir -p /build/java-bridge/lib /build/java-bridge/build \
  && curl -fSL "https://github.com/TASEmulators/freej2me-plus/releases/download/1.53/freej2me_plus-v1.53.zip" -o /tmp/freej2me.zip \
  && mkdir -p /tmp/fj_ext && unzip -q /tmp/freej2me.zip -d /tmp/fj_ext \
  && CHOSEN="$(find /tmp/fj_ext -type f -iname '*freej2me*.jar' ! -iname '*-lr.jar' ! -iname '*-sdl.jar' | head -n 1)" \
  && cp "$CHOSEN" /build/java-bridge/lib/freej2me.jar \
  && rm -rf /tmp/freej2me.zip /tmp/fj_ext \
  && find /build/java-bridge/src -type f -name '*.java' > /tmp/sources.txt \
  && javac -encoding UTF-8 -cp /build/java-bridge/lib/freej2me.jar -d /build/java-bridge/build @/tmp/sources.txt \
  && rm -f /tmp/sources.txt

FROM eclipse-temurin:21-jre-jammy

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates fontconfig fonts-dejavu-core \
  && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
  && apt-get install -y --no-install-recommends nodejs \
  && rm -rf /var/lib/apt/lists/*

COPY package.json ./
RUN npm install --omit=dev

COPY --from=java-builder /build/java-bridge/lib/freej2me.jar ./java-bridge/lib/freej2me.jar
COPY --from=java-builder /build/java-bridge/build ./java-bridge/build
COPY server ./server
COPY public ./public

RUN mkdir -p /app/data/jars /app/data/sessions

ENV HOST=0.0.0.0
ENV PORT=3080

EXPOSE 3080
VOLUME ["/app/data"]

CMD ["node", "server/index.js"]
