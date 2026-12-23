
import { initializeApp } from
  "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  collection,
  addDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const profileName = document.getElementById("profile-name");
const profileStatus = document.getElementById("profile-status");
const chatSelect = document.getElementById("chat-select");

const authScreen = document.getElementById("auth-screen");
const chatApp = document.getElementById("chat-app");
const authForm = document.getElementById("auth-form");
const authError = document.getElementById("auth-error");

const chat = document.getElementById("chat");
const form = document.getElementById("message-form");
const input = document.getElementById("message-input");

const myId = document.getElementById("my-id");
const friendId = document.getElementById("friend-id");
const status = document.getElementById("room-status");

let currentRoom = null;
let unsubscribe = null;

function credentials() {
  return [
    document.getElementById("email").value.trim(),
    document.getElementById("password").value
  ];
}

// Login
authForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    authError.textContent = "";
    await signInWithEmailAndPassword(auth, ...credentials());
  } catch (error) {
    authError.textContent = error.message;
  }
});

// Signup
document.getElementById("signup").onclick = async () => {
  if (!authForm.reportValidity()) return;

  try {
    authError.textContent = "";
    await createUserWithEmailAndPassword(auth, ...credentials());
  } catch (error) {
    authError.textContent = error.message;
  }
};

// Logout
document.getElementById("logout").onclick = () => signOut(auth);

// Check login
onAuthStateChanged(auth, (user) => {
  authScreen.hidden = !!user;
  chatApp.hidden = !user;

  if (unsubscribe) unsubscribe();

  currentRoom = null;
  unsubscribe = null;
  chat.replaceChildren();
  status.textContent = "";
  myId.value = user ? user.uid : "";
});

// Base64 encoding
function encodeMessage(text) {
  const bytes = new TextEncoder().encode(text);
  return btoa(Array.from(bytes, b => String.fromCharCode(b)).join(""));
}

function decodeMessage(code) {
  const bytes = Uint8Array.from(atob(code), c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// Long press message
function showMessage(code, isMine) {
  const bubble = document.createElement("button");
  bubble.type = "button";
  bubble.className = "message";
  if (isMine) bubble.classList.add("my-message");

  bubble.textContent = code;
  bubble.setAttribute("aria-label", "Hold to reveal message");

  let timer;

  function startHold() {
  clearTimeout(timer);

  timer = setTimeout(() => {
    try {
      bubble.textContent = decodeMessage(code);
      bubble.classList.add("is-revealed");
      bubble.setAttribute("aria-label", bubble.textContent);
    } catch {
      bubble.textContent = "Invalid message";
    }
  }, 400);
}

function stopHold() {
  clearTimeout(timer);
  bubble.classList.remove("is-revealed");
  bubble.textContent = code;
  bubble.setAttribute("aria-label", "Hold to reveal message");
}

  bubble.onpointerdown = (event) => {
    if (event.button !== 0) return;
    bubble.setPointerCapture(event.pointerId);
    startHold();
  };

  bubble.onpointerup = stopHold;
  bubble.onpointercancel = stopHold;
  bubble.onlostpointercapture = stopHold;
  bubble.onblur = stopHold;
  bubble.oncontextmenu = (event) => event.preventDefault();

  bubble.onkeydown = (event) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) startHold();
    }
  };

  bubble.onkeyup = stopHold;

  chat.appendChild(bubble);
}

// Start chat
document.getElementById("join-chat").onclick = async () => {
  const user = auth.currentUser;
  const friend = friendId.value.trim();

  if (!user || !/^[a-zA-Z0-9]+$/.test(friend) ||
      friend.length > 128 || friend === user.uid) {
    status.textContent = "Enter your friend's valid ID.";
    return;
  }

  const members = [user.uid, friend].sort();
  const roomId = members.join("_");
  const joinButton = document.getElementById("join-chat");

  joinButton.disabled = true;

  try {
    await setDoc(doc(db, "rooms", roomId), { members });

    if (auth.currentUser?.uid !== user.uid) return;

    if (unsubscribe) unsubscribe();

    currentRoom = roomId;
    chatSelect.value = roomId;
    chat.replaceChildren();
    status.textContent = "Chat connected";

    const messages = query(
      collection(db, "rooms", roomId, "messages"),
      orderBy("createdAt")
    );

    unsubscribe = onSnapshot(messages, (snapshot) => {
      chat.replaceChildren();

      snapshot.forEach((item) => {
        const message = item.data();
        showMessage(message.code, message.sender === user.uid);
      });

      chat.scrollTop = chat.scrollHeight;
    }, (error) => {
      status.textContent = error.message;
    });

  } catch (error) {
    status.textContent = error.message;
  } finally {
    joinButton.disabled = false;
  }
};

// Send message
form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const text = input.value.trim();
  const user = auth.currentUser;
  const room = currentRoom;

  if (!user || !room) {
    status.textContent = "Start a chat first.";
    return;
  }

  if (!text) return;

  // Clear the input immediately
  input.value = "";
  input.focus();

  try {
    await addDoc(
      collection(db, "rooms", room, "messages"),
      {
        code: encodeMessage(text),
        sender: user.uid,
        createdAt: serverTimestamp()
      }
    );

    if (currentRoom === room) {
      status.textContent = "Message sent";
    }
  } catch (error) {
    if (currentRoom === room) {
      status.textContent = "Send failed. " + error.message;

      if (!input.value) {
        input.value = text;
      }
    }
  }
});
onAuthStateChanged(auth, async (user) => {
  profileName.value = "";
  profileStatus.textContent = "";

  if (!user) return;

  try {
    const profile = await getDoc(doc(db, "profiles", user.uid));

    if (auth.currentUser?.uid !== user.uid) return;

    if (profile.exists()) {
      profileName.value = profile.data().displayName;
    }
  } catch (error) {
    profileStatus.textContent = error.message;
  }
});

document.getElementById("save-profile").onclick = async () => {
  const user = auth.currentUser;
  const name = profileName.value.trim();

  if (!user) return;

  if (!name || name.length > 32) {
    profileStatus.textContent = "Enter a name of 1 to 32 characters.";
    return;
  }

  try {
    await setDoc(doc(db, "profiles", user.uid), {
      displayName: name
    });

    profileStatus.textContent = "Name saved!";
  } catch (error) {
    profileStatus.textContent = error.message;
  }
};
let stopSavedChats = null;
const savedRooms = new Map();

onAuthStateChanged(auth, (user) => {
  if (stopSavedChats) stopSavedChats();

  savedRooms.clear();
  chatSelect.replaceChildren(new Option("Select a chat", ""));

  if (!user) return;

  const roomsQuery = query(
    collection(db, "rooms"),
    where("members", "array-contains", user.uid)
  );

  stopSavedChats = onSnapshot(roomsQuery, async (snapshot) => {
    const rooms = await Promise.all(
      snapshot.docs.map(async (room) => {
        const friend = room.data().members.find(
          id => id !== user.uid
        );

        if (!friend) return null;

        let name = "Chat with " + friend.slice(0, 8);

        try {
          const profile = await getDoc(doc(db, "profiles", friend));
          if (profile.exists()) name = profile.data().displayName;
        } catch (error) {
          console.error("Profile error:", error);
        }

        return { id: room.id, friend, name };
      })
    );

    if (auth.currentUser?.uid !== user.uid) return;

    savedRooms.clear();
    chatSelect.replaceChildren(new Option("Select a chat", ""));

    rooms.filter(Boolean).forEach(({ id, friend, name }) => {
      savedRooms.set(id, friend);
      chatSelect.add(new Option(name, id));
    });

    chatSelect.value = currentRoom || "";
  }, (error) => {
    console.error("Saved Chats error:", error);
    status.textContent = error.message;
  });
});

chatSelect.addEventListener("change", () => {
  const friend = savedRooms.get(chatSelect.value);
  if (!friend) return;

  friendId.value = friend;
  document.getElementById("join-chat").click();
});