/** @jsxImportSource hono/jsx */
import { Layout } from './layout.js';

export function LoginPage() {
  return (
    <Layout title="TLDL - Login" bodyClass="centered" scripts={['/js/login.js']}>
      <h1>TLDL</h1>
      <p class="tagline">Save articles, get a daily podcast</p>

      <div class="container">
        <div class="card">
          <form id="loginForm">
            <label for="email">Email Address</label>
            <input type="email" id="email" name="email" placeholder="Enter your email" required
                   autocomplete="username webauthn" autofocus />

            <label for="rssToken">Password</label>
            <input type="password" id="rssToken" name="rssToken" placeholder="Enter your password" required
                   autocomplete="current-password" />

            <div id="error" class="error" style="display: none;"></div>

            <button type="submit" id="submitBtn">Login</button>
          </form>

          <div class="divider">OR</div>

          <button type="button" id="passkeyBtn" class="btn-secondary" onclick="signInWithPasskey()">
            Sign in with passkey
          </button>
        </div>

        <p class="help">
          Don't have an account? <a href="/signup">Sign up</a>
        </p>
      </div>
    </Layout>
  );
}
