-- Lets the API change a password and delete an account from Settings.
GRANT UPDATE (password_hash) ON users TO daymark_runtime;
GRANT DELETE ON users TO daymark_runtime;
