# Runs the published Agent Firewall MCP server over stdio.
#
#   docker build -t agent-firewall-mcp packages/mcp-server
#   docker run -i --rm -e AGENT_FIREWALL_API_KEY=af_live_your_key agent-firewall-mcp
#
# It starts and lists its tools with no environment variables; a key is only
# needed to call a tool. Get a free one at https://appteck.ai
FROM node:22-alpine

# Keep this in step with the package version (a test checks it).
RUN npm install --global --omit=dev --no-audit --no-fund @appteck/agent-firewall-mcp@0.1.4 \
  && npm cache clean --force

USER node
ENTRYPOINT ["agent-firewall-mcp"]
