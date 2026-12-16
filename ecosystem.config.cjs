// PM2 settings for the live server (EC2). Used by .github/workflows/deploy.yml.
//
// Cluster mode with one copy: on `pm2 reload`, PM2 starts the new copy and waits until it answers
// before stopping the old one, so RAMA never goes down during a deploy.
//
// Each deploy builds into whichever of .next-a / .next-b isn't live, then writes its name to
// .deploy-active and reloads onto the new build. The build that was live is left untouched until
// the next deploy, so the running app never reads half-written files.
const fs = require('fs')
const path = require('path')

const marker = path.join(__dirname, '.deploy-active')
const distDir = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : '.next'

module.exports = {
  apps: [
    {
      name: 'rama',
      cwd: __dirname,
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      exec_mode: 'cluster',
      instances: 1,
      env: {
        NODE_ENV: 'production',
        NEXT_DIST_DIR: distDir,
      },
    },
  ],
}
