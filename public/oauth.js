// The sign-in window lands here with the answer in the address; it hands it to the app and closes.
if (window.opener) window.opener.postMessage({ type: 'ficsit-oauth', search: location.search }, location.origin);
window.close();
