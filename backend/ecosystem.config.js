module.exports = {
  apps: [{
    name: 'exam-api',
    script: 'server.js',
    cwd: '/opt/exam-session-api',
    env: {
      JWT_SECRET: 'exam-platform-jwt-secret-2026-almustafa',
      NODE_ENV: 'production',
      PG_HOST: '127.0.0.1',
      PG_PORT: '5432',
      PG_DATABASE: 'exam_system',
      PG_USER: 'examapp',
      PG_PASSWORD: 'ExamApp2026secure'
    },
    max_restarts: 10,
    restart_delay: 1000
  }]
};
