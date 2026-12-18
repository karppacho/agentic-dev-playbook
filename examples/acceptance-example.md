# Приёмка фильтра «Без срока»

> Вымышленный учебный пример. Команды, результаты и diff относятся к условному проекту, а не к реальным запускам.

Изменение объединено только в учебной ветке `integration/due-filter`. На синтетических данных список отбирает задачи без срока и не показывает недоступные. Результат готов к ручной приёмке, но ещё не принят владельцем продукта.

## Что проверено

Координатор просмотрел полный diff от исходной базы до состояния после объединения всех частей. В выборке сохранено исходное условие доступа, а ограничение по сроку применяется до пагинации. Настройки прав, схема базы и инфраструктура не менялись.

| Команда в интеграционной копии | Результат в учебном сценарии |
| --- | --- |
| `git diff "$BASE"...HEAD` и `git status --short` | Изменены только файлы из плана, незакоммиченных изменений нет. |
| `npm run test:api -- tests/api/tasks-due.test.ts` | Проверены обычный список, отбор без срока, отказ в показе недоступной задачи, сочетание со статусом, пагинация и отклонение неверного ввода. |
| `npm run test:browser -- tests/browser/tasks-due.spec.ts` | Проверены переключение, сброс страницы, обновление браузера, сохранение статуса и возврат к прежней выдаче. Использовались настольный режим и узкий экран в эмуляции. |
| `npm run typecheck` | Типы интегрированного кода проверены. |
| `npm run test:integration` | Общий набор интеграционных тестов прошёл без пропусков. |
| `npm run build` | Интегрированная версия собрана. Сборка не публиковалась. |

<details>
<summary>Полный учебный diff для выборки, переключателя и проверок</summary>

```diff
diff --git a/server/tasks/list.ts b/server/tasks/list.ts
--- a/server/tasks/list.ts
+++ b/server/tasks/list.ts
@@ -1,9 +1,17 @@
 import { tasksVisibleTo } from './access';
 import { paginateTasks, filterTaskStatus } from './query';

 export async function listTasks(request: TaskRequest, reply: TaskReply) {
+  const { due } = request.query;
+  if (due !== undefined && due !== 'none') {
+    return reply.status(400).send({ message: 'Некорректный фильтр срока' });
+  }
+
   const visible = tasksVisibleTo(request.viewer);
   const filtered = filterTaskStatus(visible, request.query.status);
+  if (due === 'none') {
+    filtered.whereNull('due_at');
+  }

   return reply.send(await paginateTasks(filtered, request.query));
 }
diff --git a/web/tasks/TaskList.tsx b/web/tasks/TaskList.tsx
--- a/web/tasks/TaskList.tsx
+++ b/web/tasks/TaskList.tsx
@@ -1,15 +1,32 @@
 import { useSearchParams } from '../routing';
 import { useTasks } from './useTasks';
 import { Filters, StatusFilter, TaskRows } from './components';

 export function TaskList() {
-  const [params] = useSearchParams();
+  const [params, setParams] = useSearchParams();
   const tasks = useTasks(params);
+  const withoutDueDate = params.get('due') === 'none';
+
+  function toggleDueFilter() {
+    const next = new URLSearchParams(params);
+    if (withoutDueDate) {
+      next.delete('due');
+    } else {
+      next.set('due', 'none');
+    }
+    next.delete('page');
+    setParams(next);
+  }

   return (
     <>
-      <Filters><StatusFilter /></Filters>
+      <Filters>
+        <StatusFilter />
+        <button type="button" aria-pressed={withoutDueDate} onClick={toggleDueFilter}>
+          Без срока
+        </button>
+      </Filters>
       <TaskRows tasks={tasks} />
     </>
   );
 }
diff --git a/tests/api/tasks-due.test.ts b/tests/api/tasks-due.test.ts
new file mode 100644
--- /dev/null
+++ b/tests/api/tasks-due.test.ts
@@ -0,0 +1,32 @@
+import { expect, test } from 'vitest';
+import { taskListFixture } from '../fixtures/tasks';
+
+test('фильтр срока сужает доступную выдачу до пагинации', async () => {
+  const { asMember } = await taskListFixture([
+    { title: 'Открытая со сроком', status: 'open', due: 'future', visible: true },
+    { title: 'Открытая без срока', status: 'open', due: null, visible: true },
+    { title: 'Скрытая без срока', status: 'open', due: null, visible: false },
+    { title: 'Закрытая без срока', status: 'closed', due: null, visible: true },
+  ]);
+  // Фикстура фиксирует порядок задач и изолирует данные каждого теста.
+  const baseline = await asMember.listTasks('?status=open');
+  expect(baseline.titles).toEqual(['Открытая со сроком', 'Открытая без срока']);
+
+  const withoutDue = await asMember.listTasks('?due=none');
+  expect(withoutDue.titles).toEqual(['Открытая без срока', 'Закрытая без срока']);
+
+  const combined = await asMember.listTasks('?status=open&due=none');
+  expect(combined.titles).toEqual(['Открытая без срока']);
+
+  const firstPage = await asMember.listTasks('?status=open&due=none&limit=1');
+  expect(firstPage.titles).toEqual(['Открытая без срока']);
+});
+
+test.each(['?due=other', '?due=none&due=none'])(
+  'не принимает неподдерживаемый параметр %s',
+  async (query) => {
+    const { asMember } = await taskListFixture([]);
+    const response = await asMember.get('/tasks' + query);
+    expect(response.status).toBe(400);
+  },
+);
diff --git a/tests/browser/tasks-due.spec.ts b/tests/browser/tasks-due.spec.ts
new file mode 100644
--- /dev/null
+++ b/tests/browser/tasks-due.spec.ts
@@ -0,0 +1,30 @@
+import { expect, test } from '../fixtures/browser';
+
+test('переключатель сохраняет статус и состояние при обновлении', async ({
+  memberPage,
+  seedTasks,
+}) => {
+  await seedTasks([
+    { title: 'Открытая со сроком', status: 'open', due: 'future', visible: true },
+    { title: 'Открытая без срока', status: 'open', due: null, visible: true },
+    { title: 'Закрытая без срока', status: 'closed', due: null, visible: true },
+  ]);
+
+  await memberPage.goto('/tasks?status=open&page=2');
+  const filter = memberPage.getByRole('button', { name: 'Без срока' });
+  await expect(filter).toHaveAttribute('aria-pressed', 'false');
+  await filter.click();
+  await expect(memberPage).toHaveURL(/\/tasks\?status=open&due=none$/);
+  await expect(memberPage.getByText('Открытая без срока', { exact: true })).toBeVisible();
+  await expect(memberPage.getByText('Открытая со сроком', { exact: true })).toHaveCount(0);
+  await expect(memberPage.getByText('Закрытая без срока', { exact: true })).toHaveCount(0);
+
+  await memberPage.reload();
+  await expect(filter).toHaveAttribute('aria-pressed', 'true');
+  await expect(memberPage.getByText('Открытая без срока', { exact: true })).toBeVisible();
+
+  await filter.click();
+  await expect(memberPage).toHaveURL(/\/tasks\?status=open$/);
+  await expect(filter).toHaveAttribute('aria-pressed', 'false');
+  await expect(memberPage.getByText('Открытая со сроком', { exact: true })).toBeVisible();
+});
```

</details>

## Что осталось за человеком

Владелец продукта на интеграционном стенде сверяет расположение переключателя и понятность состояний с согласованным макетом. На компьютере и физическом телефоне он проверяет включение и выключение фильтра, сочетание со статусом и сохранение состояния после обновления. Автотест подтверждает поведение браузера, но не удобство на устройстве. Физический телефон, реальные аккаунты и рабочая среда в этом примере не проверялись.

Владелец продукта пока не принял реализацию и не давал отдельного разрешения на выкладку.

См. [исходный план](./plan-example.md) и [правила приёмки](../docs/acceptance.md).
