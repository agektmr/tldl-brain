/** @jsxImportSource hono/jsx */
import { Layout } from './layout.js';

export function SignupPage() {
  return (
    <Layout title="TLDL - Sign Up" bodyClass="centered" scripts={['/js/signup.js']}>
      <h1>TLDL</h1>
      <p class="tagline">Create your account</p>

      <div class="container">
        <div class="card">
          {/* Sign up form */}
          <div id="signupSection">
            <form id="signupForm">
              <label for="email">Email Address</label>
              <input type="email" id="email" name="email" placeholder="Enter your email" required />

              <label for="invitationCode">Invitation Code</label>
              <input type="text" id="invitationCode" name="invitationCode" placeholder="Enter your invitation code" required />

              <div id="error" class="error" style="display: none;"></div>

              <button type="submit" id="submitBtn">Sign Up</button>
            </form>
          </div>

          {/* Success message with credentials */}
          <div id="successSection" style="display: none;">
            <div id="passkeyStatus" style="display: none;" class="alert alert-success"></div>

            <div class="warning">
              Save these credentials! You will need them to log in.
            </div>

            <div class="credentials">
              <label>Email Address</label>
              <code id="displayEmail"></code>

              <label>Password</label>
              <code id="displayRssToken"></code>
            </div>

            <button id="copyBtn">Copy Credentials</button>
            <a href="#" id="dashboardLink" class="btn" style="background: var(--success);">Go to Dashboard</a>
          </div>
        </div>

        <p class="help">
          Already have an account? <a href="/">Login</a>
        </p>
      </div>
    </Layout>
  );
}
