// The page in the window of Decky. It has no state of its own: the page of the editor opens it and draws into it, see decky.js.
// Only lists and hover texts work by themselves here, because they belong to the window they are in.
import './popups.js';

window.opener?.deckChat?.(window);
