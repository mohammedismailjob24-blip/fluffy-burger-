# Fluffy Burger Security Specification (Phase 0 TDD)

## 1. Data Invariants
- Every document ID on single-document operations matches `^[a-zA-Z0-9_\-]+$` and is `<= 128` characters.
- `categories`, `menuItems`, and `storeSettings` are publicly readable (so storefront visitors can browse the live menu immediately) and strictly writable only by verified admins (`isAdmin()`).
- `admins` collection is only readable by the document owner or verified admins, and only writable by verified admins (bootstrapped admin email verified with `email_verified == true`).
- `orders` contain customer PII (`customerPhone`, `customerName`, `branch`). Public reads/lists are strictly forbidden. Authenticated verified users may create an order with `userId == request.auth.uid` and `status == 'pending'`, and may only read/list their own orders. Only admins can list all orders or transition order `status`.
- Terminal order states (`completed`, `cancelled`) are locked against non-admin updates.
- Every `createdAt` and `updatedAt` timestamp must equal `request.time`.
- Every `string` field has an explicit `.size()` upper bound; every array (`ingredientsEn`, `ingredientsAr`, `spiceOptions`, `branches`) is strictly bounded in size with first-element type validation when non-empty.
- Every `update` block starts with the entity validation helper and uses `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated menu edit**: `{ nameEn: "Free Burger", singlePrice: 0 }` on `menuItems/sweet-heat` -> PERMISSION_DENIED.
2. **Non-admin verified user editing price**: `sandwichPrice: 0.01` on `menuItems/fluffy-burger` -> PERMISSION_DENIED.
3. **Spoofed admin email with `email_verified: false`**: Any write to `menuItems` -> PERMISSION_DENIED.
4. **Shadow field injection on category create**: Extra field `isHiddenBackdoor: true` -> PERMISSION_DENIED.
5. **ID poisoning**: Creating `menuItems/` with 200-char ID or spaces/slashes -> PERMISSION_DENIED.
6. **Negative price attack**: `sandwichPrice: -5` on `menuItems/classic-burger` -> PERMISSION_DENIED.
7. **Unbounded array attack**: `ingredientsEn` with 100 strings -> PERMISSION_DENIED.
8. **Forged timestamp**: Creating `menuItems/test` with client `createdAt: new Date(0)` -> PERMISSION_DENIED.
9. **Order identity spoofing**: Creating `orders/o1` with `userId: "someone-else"` -> PERMISSION_DENIED.
10. **Order status shortcutting**: Customer creating `orders/o2` with `status: "completed"` -> PERMISSION_DENIED.
11. **PII scrape**: Non-admin user issuing `list` on `orders` without `userId == auth.uid` -> PERMISSION_DENIED.
12. **Self-promotion to admin**: Regular user creating `admins/<theirUid>` -> PERMISSION_DENIED.
