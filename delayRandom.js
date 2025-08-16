// function delayRandom(min, max, event) {
//   const ms = (Math.floor(Math.random() * (max - min + 1)) + min) * 1000;
//   if (event && event.sender && typeof event.sender.send === 'function') {
//     event.sender.send('log', `⏳ Waiting ${ms/1000} seconds...`);
//   }
//   return new Promise(resolve => setTimeout(resolve, ms));
// }

// module.exports = delayRandom;
function delayRandom(min, max, event) {
  const ms = (Math.random() * (max - min) + min) * 1000;
  if (event && event.sender && typeof event.sender.send === 'function') {
    event.sender.send('log', `⏳ Waiting ${(ms / 1000).toFixed(2)} seconds...`);
  }
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = delayRandom;
