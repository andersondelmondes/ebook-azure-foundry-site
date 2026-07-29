// Estado global leve da aplicacao (flags de shutdown, etc.)
const state = {
  isShuttingDown: false,
};

function markShuttingDown() {
  state.isShuttingDown = true;
}

module.exports = { state, markShuttingDown };