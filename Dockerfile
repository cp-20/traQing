FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
# 事前コンパイルは型の情報も使うので、開発用の型定義も入れる。
RUN bun install --frozen-lockfile
COPY tsconfig.json ./
COPY public ./public
COPY scripts ./scripts
COPY src ./src
RUN bun run build

# シェルもパッケージ管理も持たないイメージ。証明書とglibcだけが入っている。
FROM gcr.io/distroless/base-debian13:nonroot@sha256:90ec1ffea069bc956aefca8e868eaf22db7126950e25fc63913c07a5c518ec75
LABEL org.opencontainers.image.source=https://github.com/cp-20/traQing
WORKDIR /app
COPY --from=build /app/dist/traqing ./
COPY --from=build /app/dist/client ./dist/client
COPY migrations ./migrations
EXPOSE 8080
ENTRYPOINT ["./traqing"]
CMD ["serve"]
