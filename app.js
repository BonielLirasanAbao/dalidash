
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  addDoc,
  collection,
  query,
  orderBy,
  onSnapshot,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// DaliDash Firebase connection
const firebaseConfig = {
  apiKey: "AIzaSyD4MC2u-Q4uSNOMRzAX-H7r1e_VMHE9ZeI",
  authDomain: "dalidash-8aa48.firebaseapp.com",
  projectId: "dalidash-8aa48",
  storageBucket: "dalidash-8aa48.firebasestorage.app",
  messagingSenderId: "933755601368",
  appId: "1:933755601368:web:10a2bc87913c6e0e54b2ad",
  measurementId: "G-6MMWD39MKG"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const root = document.getElementById("app");

root.innerHTML = `
<style>
.dd-wrap { text-align:left; margin-top:35px; }
.dd-card { background:white; padding:22px; border-radius:14px;
  margin:15px 0; box-shadow:0 3px 14px #0000000d; }
.dd-wrap input, .dd-wrap textarea, .dd-wrap select {
  width:100%; padding:12px; margin:7px 0 12px;
  border:1px solid #ddd; border-radius:8px; font-size:15px;
}
.dd-btn { background:#f97316; color:white; border:0; padding:12px 18px;
  border-radius:8px; cursor:pointer; font-weight:bold; margin:4px; }
.dd-btn.secondary { background:#57534e; }
.dd-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:15px; }
.dd-muted { color:#78716c; font-size:14px; }
.dd-price { color:#ea580c; font-weight:bold; font-size:20px; }
.dd-section { margin-top:28px; }
</style>

<div class="dd-wrap">
  <div id="message" class="dd-muted"></div>

  <section id="auth-area" class="dd-card">
    <h2>Welcome to DaliDash 👋</h2>
    <p class="dd-muted">Login or create your customer account.</p>

    <label>Email address</label>
    <input id="email" type="email" placeholder="Enter your email">

    <label>Password</label>
    <input id="password" type="password" placeholder="Enter your password">

    <button class="dd-btn" id="login-btn">Login</button>
    <button class="dd-btn secondary" id="register-btn">Create Account</button>
  </section>

  <section id="dashboard" hidden>
    <div class="dd-card">
      <h2 id="greeting">Hello!</h2>
      <p id="role-label" class="dd-muted"></p>
      <button class="dd-btn secondary" id="logout-btn">Logout</button>
    </div>

    <div class="dd-section">
      <h2>🛍️ Available Products</h2>
      <div id="products" class="dd-grid">
        <p>Loading products...</p>
      </div>
    </div>

    <div id="admin-area" class="dd-card" hidden>
      <h2>⚙️ Admin Dashboard</h2>
      <h3>Add a product</h3>
      <input id="product-name" placeholder="Product name">
      <input id="product-price" type="number" min="0" placeholder="Price">
      <input id="product-stock" type="number" min="0" placeholder="Stock quantity">
      <input id="product-image" placeholder="Image URL (optional)">
      <button class="dd-btn" id="add-product-btn">Add Product</button>
    </div>

    <div class="dd-section">
      <h2>📦 My Orders</h2>
      <div id="orders"><p>No orders yet.</p></div>
    </div>

    <div id="admin-orders" class="dd-section" hidden>
      <h2>📋 All Customer Orders</h2>
      <div id="all-orders"></div>
    </div>
  </section>
</div>
`;

const $ = id => document.getElementById(id);
const message = text => $("message").textContent = text;

let currentUser = null;
let currentRole = "customer";
let productsCache = [];
let unsubscribeProducts = null;
let unsubscribeOrders = null;
let unsubscribeAllOrders = null;

$("register-btn").addEventListener("click", async () => {
  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || password.length < 6) {
    message("Please enter a valid email and a password with at least 6 characters.");
    return;
  }

  try {
    const result = await createUserWithEmailAndPassword(auth, email, password);

    await setDoc(doc(db, "users", result.user.uid), {
      email,
      role: "customer",
      createdAt: serverTimestamp()
    });

    message("Account created successfully!");
  } catch (error) {
    message(error.message);
  }
});

$("login-btn").addEventListener("click", async () => {
  const email = $("email").value.trim();
  const password = $("password").value;

  try {
    await signInWithEmailAndPassword(auth, email, password);
    message("Login successful!");
  } catch (error) {
    message(error.message);
  }
});

$("logout-btn").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async user => {
  currentUser = user;

  if (!user) {
    $("auth-area").hidden = false;
    $("dashboard").hidden = true;
    stopListeners();
    return;
  }

  try {
    const userRef = doc(db, "users", user.uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      await setDoc(userRef, {
        email: user.email,
        role: "customer",
        createdAt: serverTimestamp()
      });
    }

    const profile = (await getDoc(userRef)).data();
    currentRole = profile.role || "customer";

    $("auth-area").hidden = true;
    $("dashboard").hidden = false;
    $("greeting").textContent = "Hello, " + (user.email || "Customer") + "!";
    $("role-label").textContent = "Account type: " + currentRole;

    $("admin-area").hidden = currentRole !== "admin";
    $("admin-orders").hidden = currentRole !== "admin";

    listenProducts();
    listenOrders();

    if (currentRole === "admin") listenAllOrders();

  } catch (error) {
    message("Account setup error: " + error.message);
  }
});

function stopListeners() {
  if (unsubscribeProducts) unsubscribeProducts();
  if (unsubscribeOrders) unsubscribeOrders();
  if (unsubscribeAllOrders) unsubscribeAllOrders();

  unsubscribeProducts = null;
  unsubscribeOrders = null;
  unsubscribeAllOrders = null;
}

function listenProducts() {
  if (unsubscribeProducts) unsubscribeProducts();

  unsubscribeProducts = onSnapshot(
    collection(db, "products"),
    snapshot => {
      productsCache = snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
      }));

      renderProducts();
    },
    error => message("Products: " + error.message)
  );
}

function renderProducts() {
  const area = $("products");

  const available = productsCache.filter(
    product => product.active !== false
  );

  if (!available.length) {
    area.innerHTML = "<p>No products available yet.</p>";
    return;
  }

  area.innerHTML = available.map(product => `
    <div class="dd-card">
      ${product.image ? `<img src="${escapeHTML(product.image)}"
        alt="" style="width:100%;height:150px;object-fit:cover;border-radius:9px">` : ""}
      <h3>${escapeHTML(product.name || "Product")}</h3>
      <p class="dd-price">₱${Number(product.price || 0).toFixed(2)}</p>
      <p class="dd-muted">Stock: ${Number(product.stock || 0)}</p>
      ${currentRole === "customer" ? `
        <button class="dd-btn" data-order="${product.id}"
          ${Number(product.stock || 0) <= 0 ? "disabled" : ""}>
          Order Now
        </button>` : ""}
      ${currentRole === "admin" ? `
        <button class="dd-btn secondary" data-hide="${product.id}">
          ${product.active === false ? "Show" : "Hide"}
        </button>
        <button class="dd-btn" data-delete="${product.id}">Delete</button>
      ` : ""}
    </div>
  `).join("");

  area.querySelectorAll("[data-order]").forEach(button => {
    button.addEventListener("click", () => placeOrder(button.dataset.order));
  });

  area.querySelectorAll("[data-hide]").forEach(button => {
    button.addEventListener("click", () => toggleProduct(button.dataset.hide));
  });

  area.querySelectorAll("[data-delete]").forEach(button => {
    button.addEventListener("click", () => deleteProduct(button.dataset.delete));
  });
}

$("add-product-btn").addEventListener("click", async () => {
  if (currentRole !== "admin") return;

  const name = $("product-name").value.trim();
  const price = Number($("product-price").value);
  const stock = Number($("product-stock").value);
  const image = $("product-image").value.trim();

  if (!name || !Number.isFinite(price) || price < 0 ||
      !Number.isInteger(stock) || stock < 0) {
    message("Please enter a product name, valid price, and stock quantity.");
    return;
  }

  try {
    await addDoc(collection(db, "products"), {
      name, price, stock, image,
      active: true,
      createdAt: serverTimestamp()
    });

    $("product-name").value = "";
    $("product-price").value = "";
    $("product-stock").value = "";
    $("product-image").value = "";
    message("Product added!");
  } catch (error) {
    message("Could not add product: " + error.message);
  }
});

async function placeOrder(productId) {
  const product = productsCache.find(item => item.id === productId);

  if (!product || Number(product.stock || 0) < 1) {
    message("This product is currently out of stock.");
    return;
  }

  try {
    await addDoc(collection(db, "orders"), {
      customerId: currentUser.uid,
      customerEmail: currentUser.email,
      productId,
      productName: product.name,
      quantity: 1,
      total: Number(product.price || 0),
      status: "Order received",
      createdAt: serverTimestamp()
    });

    message("Your order has been placed!");
  } catch (error) {
    message("Order failed: " + error.message);
  }
}

function listenOrders() {
  if (unsubscribeOrders) unsubscribeOrders();

  const ordersQuery = query(
    collection(db, "orders"),
    orderBy("createdAt", "desc")
  );

  unsubscribeOrders = onSnapshot(ordersQuery, snapshot => {
    const mine = snapshot.docs
      .map(item => ({ id: item.id, ...item.data() }))
      .filter(order => order.customerId === currentUser.uid);

    $("orders").innerHTML = mine.length ? mine.map(order => `
      <div class="dd-card">
        <h3>${escapeHTML(order.productName || "Order")}</h3>
        <p>Total: ₱${Number(order.total || 0).toFixed(2)}</p>
        <p>Status: <strong>${escapeHTML(order.status || "Pending")}</strong></p>
      </div>
    `).join("") : "<p>No orders yet.</p>";
  }, error => message("Orders: " + error.message));
}

function listenAllOrders() {
  if (unsubscribeAllOrders) unsubscribeAllOrders();

  unsubscribeAllOrders = onSnapshot(
    query(collection(db, "orders"), orderBy("createdAt", "desc")),
    snapshot => {
      const all = snapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
      }));

      $("all-orders").innerHTML = all.length ? all.map(order => `
        <div class="dd-card">
          <h3>${escapeHTML(order.productName || "Order")}</h3>
          <p>${escapeHTML(order.customerEmail || "")}</p>
          <p>Total: ₱${Number(order.total || 0).toFixed(2)}</p>
          <p>Status: ${escapeHTML(order.status || "")}</p>
          <select data-status="${order.id}">
            ${[
              "Order received",
              "Preparing",
              "Ready for pickup",
              "Out for delivery",
              "Delivered"
            ].map(status => `
              <option value="${status}" ${order.status === status ? "selected" : ""}>
                ${status}
              </option>
            `).join("")}
          </select>
        </div>
      `).join("") : "<p>No customer orders yet.</p>";

      $("all-orders").querySelectorAll("[data-status]").forEach(select => {
        select.addEventListener("change", async () => {
          try {
            await updateDoc(doc(db, "orders", select.dataset.status), {
              status: select.value,
              updatedAt: serverTimestamp()
            });
            message("Order status updated!");
          } catch (error) {
            message("Status update failed: " + error.message);
          }
        });
      });
    },
    error => message("Admin orders: " + error.message)
  );
}

async function toggleProduct(id) {
  const product = productsCache.find(item => item.id === id);
  if (!product || currentRole !== "admin") return;

  try {
    await updateDoc(doc(db, "products", id), {
      active: product.active === false
    });
    message("Product visibility updated.");
  } catch (error) {
    message(error.message);
  }
}

async function deleteProduct(id) {
  if (currentRole !== "admin") return;
  if (!confirm("Are you sure you want to delete this product?")) return;

  try {
    const { deleteDoc } = await import(
      "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js"
    );
    await deleteDoc(doc(db, "products", id));
    message("Product deleted.");
  } catch (error) {
    message(error.message);
  }
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}
