# Security Specification for Bafer - Tasación Inteligente VO

## 1. Data Invariants
- An appraisal must be associated with a valid `user_id`.
- Only admins and tasadores can set or update the `valuation_data`.
- A user can only see their own appraisals unless they have elevated roles (admin, tasador, empleado).
- User profiles are protected; only the owner or an admin can modify them.

## 2. The "Dirty Dozen" Payloads

### P1: Unauthorized Appraisal Creation
```json
{
  "client_name": "Ghost",
  "brand_model": "Stolen Car",
  "user_id": "someone_elses_uid"
}
```
**Expected**: PERMISSION_DENIED (user_id must match request.auth.uid)

### P2: Unauthorized Appraisal Read
**Target**: `appraisals/target_id` (where owner is not the current user)
**Expected**: PERMISSION_DENIED (for non-admin/tasador/empleado)

### P3: Price Manipulation by Normal User
```json
{
  "valuation_data": { "finalOffer": 999999 }
}
```
**Expected**: PERMISSION_DENIED (only admin/tasador can change valuation)

### P4: Role Escalation in User Profile
```json
{
  "role": "admin"
}
```
**Expected**: PERMISSION_DENIED (only admins can change roles)

### P5: Missing Required Fields in Appraisal
```json
{
  "client_name": "Incomplete"
}
```
**Expected**: PERMISSION_DENIED (missing brand_model, user_id, etc.)

### P6: Invalid Vehicle Zone Injection
```json
{
  "checklist": { "bodywork_damages": ["invalid_zone_123"] }
}
```
**Expected**: PERMISSION_DENIED (validation check on zone IDs)

### P7: Spoofing Created Timestamp
```json
{
  "created_at": "2000-01-01T00:00:00Z"
}
```
**Expected**: PERMISSION_DENIED (must match request.time)

### P8: Overwriting Appraisal Owner
```json
{
  "user_id": "admin_uid"
}
```
**Expected**: PERMISSION_DENIED (user_id is immutable)

### P9: Blanket Collection Download
**Target**: `getDocs(collection(db, 'users'))`
**Expected**: PERMISSION_DENIED (isSignedIn() blanket read is forbidden)

### P10: Deleting Other's Appraisals
**Target**: `deleteDoc(doc(db, 'appraisals', 'others_id'))`
**Expected**: PERMISSION_DENIED

### P11: Modifying Appraisal after Status 'cerrado'
```json
{
  "brand_model": "New Model"
}
```
**Expected**: PERMISSION_DENIED (Terminal state locking)

### P12: Injecting Large Payloads
```json
{
  "observations": "A".repeat(2000000)
}
```
**Expected**: PERMISSION_DENIED (Size enforcement)
