try {
  const { webFrame } = require('electron');
  webFrame.insertCSS('html,body,#app{background-color:#282828!important;color:#ebdbb2!important;}html{color-scheme:dark;}');
} catch (e) {}
