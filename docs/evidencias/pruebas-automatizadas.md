# Evidencia de pruebas automatizadas

Resultado de `./mvnw test` en `order/` (también lo ejecuta el job `order-tests` del CI en cada pull request).

| Clase | Prueba | Resultado | Tiempo (s) |
|---|---|---|---|
| `IntegrityTests` | `validOrderIsSavedWithItsItems` | OK | 0.985 |
| `IntegrityTests` | `databaseRejectsNonPositiveQuantity` | OK | 0.045 |
| `IntegrityTests` | `createRollsBackWhenDatabaseFailsAfterInsert` | OK | 0.065 |
| `IntegrityTests` | `invalidDataIsRejectedAndNothingIsSaved` | OK | 0.131 |
| `IntegrityTests` | `oversizedOrderIsRejected` | OK | 0.073 |
| `IntegrityTests` | `createRollsBackWhenSecondItemFails` | OK | 0.022 |
| `IntegrityTests` | `productServiceDownReturns503AndSavesNothing` | OK | 0.019 |
| `OrderApiTests` | `orderStaysPendingWhenStockCannotBeDiscounted` | OK | 1.383 |
| `OrderApiTests` | `statusFollowsAllowedTransitions` | OK | 0.114 |
| `OrderApiTests` | `pricesComeFromTheCatalog` | OK | 0.022 |
| `OrderApiTests` | `onlyAdminSoftDeletes` | OK | 0.038 |
| `OrderApiTests` | `cancellingAPendingOrderLeavesStockAlone` | OK | 0.054 |
| `OrderApiTests` | `confirmingDiscountsStockAndCancellingReturnsIt` | OK | 0.067 |
| `OrderApiTests` | `itemsCanBeManagedWhilePending` | OK | 0.234 |
| `OrderApiTests` | `clientsOnlyReachTheirOwnOrders` | OK | 0.150 |
| `OrderApiTests` | `healthIsPublicAndOrdersRequireToken` | OK | 0.014 |
| `OrderApplicationTests` | `contextLoads` | OK | 0.006 |
| `SecurityControlsTests` | `maliciousRequestIdIsReplaced(CapturedOutput)` | OK | 0.050 |
| `SecurityControlsTests` | `integrityErrorHidesDatabaseDetails` | OK | 0.016 |
| `SecurityControlsTests` | `auditLogRecordsActorAndRequestId(CapturedOutput)` | OK | 0.049 |
| `SecurityControlsTests` | `auditLogNeverContainsToken(CapturedOutput)` | OK | 0.019 |
| `SecurityControlsTests` | `expiredTokenIsRejected` | OK | 0.059 |

Total: 22 pruebas, 0 fallos. BUILD SUCCESS.
