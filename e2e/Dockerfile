# The browsers in this image belong to one Playwright release, so its tag and the
# @playwright/test version in package.json move together.
FROM mcr.microsoft.com/playwright:v1.65.2-noble@sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5
WORKDIR /e2e
RUN npm install -g npm@12.2.1 --no-audit --no-fund
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
USER pwuser
CMD ["node_modules/.bin/playwright", "test"]
