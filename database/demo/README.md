# Sanitized demo database

These SQL files create the local MySQL databases needed for the demo. They contain synthetic demo rows only; no production customer data, password hashes, API keys, or database credentials are included.

Run each file against MySQL with an account allowed to create databases:

```powershell
Get-ChildItem database/demo/*.sql | ForEach-Object {
  mysql -u root -p < $_.FullName
}
```

The service `.env` files select these database names: `auth_db`, `store_db`, `product_db`, `customer_db`, and `order_db`.

Auth does not seed a password. Set `DEFAULT_ADMIN_USERNAME`, `DEFAULT_ADMIN_PASSWORD`, and `JWT_SECRET` locally; `auth-service` creates the admin hash at startup.
