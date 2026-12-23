// Runs only when the person clicks the icon: activeTab gives access to that one page, nothing else.
const FILES = ['convert', 'classify', 'values', 'explain', 'page', 'panel'].map((f) => `src/${f}.js`);

chrome.action.onClicked.addListener(async (tab) => {
  const target = { tabId: tab.id };
  const [{ result: loaded }] = await chrome.scripting.executeScript({ target, func: () => Boolean(globalThis.SathiForms?.toggle) });
  if (!loaded) await chrome.scripting.executeScript({ target, files: FILES });
  await chrome.scripting.executeScript({ target, func: () => globalThis.SathiForms.toggle() });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message === 'open-details') chrome.runtime.openOptionsPage();
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
});
