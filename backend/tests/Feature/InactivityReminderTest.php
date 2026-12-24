<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\User;
use App\Notifications\InactivityReminderNotification;
use App\Services\AuditService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class InactivityReminderTest extends TestCase
{
    use RefreshDatabase;

    private function inactiveUser(int $days, array $attributes = []): User
    {
        $user = User::factory()->create($attributes);
        $user->forceFill(['created_at' => now()->subDays($days)])->saveQuietly();

        return $user;
    }

    public function test_a_regular_user_cannot_list_or_send_reminders(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user, 'sanctum')->getJson('/api/v1/admin/reminders?days=7')->assertForbidden();
        $this->actingAs($user, 'sanctum')->postJson('/api/v1/admin/reminders', ['days' => 7])->assertForbidden();
    }

    public function test_only_eligible_inactive_users_are_listed(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $admin->forceFill(['created_at' => now()->subDays(100)])->saveQuietly();

        $old = $this->inactiveUser(40);
        $this->inactiveUser(3); // trop récent
        $this->inactiveUser(40, ['email_verified_at' => null]); // non vérifié
        $this->inactiveUser(40, ['preferences' => ['notifications_enabled' => false]]); // emails désactivés
        $this->inactiveUser(40, ['last_reminder_sent_at' => now()->subDays(2)]); // déjà relancé

        // Inscrit depuis longtemps, mais s'est connecté hier.
        $recent = $this->inactiveUser(40);
        AuditLog::create(['user_id' => $recent->id, 'action' => AuditService::LOGIN_SUCCEEDED, 'created_at' => now()->subDay()]);

        $response = $this->actingAs($admin, 'sanctum')->getJson('/api/v1/admin/reminders?days=14')->assertOk();

        $response->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.id', $old->id)
            ->assertJsonPath('data.0.days_inactive', 40);
    }

    public function test_reminders_are_sent_to_selected_users_and_not_twice(): void
    {
        Notification::fake();
        $admin = User::factory()->create(['role' => 'admin']);
        $alice = $this->inactiveUser(30);
        $bob = $this->inactiveUser(30);

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/v1/admin/reminders', ['days' => 14, 'user_ids' => [$alice->id]])
            ->assertOk()
            ->assertJsonPath('sent', 1);

        Notification::assertSentTo($alice, InactivityReminderNotification::class, fn ($n) => $n->daysInactive === 30);
        Notification::assertNotSentTo($bob, InactivityReminderNotification::class);
        $this->assertNotNull($alice->fresh()->last_reminder_sent_at);
        $this->assertDatabaseHas('auditlogs', ['action' => 'admin.reminder.sent', 'user_id' => $admin->id]);

        // Sans sélection : tous les relançables, Alice étant en période de carence.
        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/v1/admin/reminders', ['days' => 14])
            ->assertOk()
            ->assertJsonPath('sent', 1);

        Notification::assertSentToTimes($alice, InactivityReminderNotification::class, 1);
        Notification::assertSentTo($bob, InactivityReminderNotification::class);
    }

    public function test_the_email_is_warm_and_links_to_the_app(): void
    {
        $user = User::factory()->make(['name' => 'Awa Diallo']);
        $mail = (new InactivityReminderNotification(45))->toMail($user);
        $html = (string) $mail->render();
        $appUrl = rtrim((string) config('app.frontend_url'), '/');

        $this->assertSame('Awa, vos finances vous attendent 🌱', $mail->subject);
        $this->assertStringContainsString('Vous nous avez manqué, Awa&nbsp;!', $html);
        $this->assertStringContainsString("plus d&#039;un mois", $html);
        $this->assertStringContainsString('href="'.$appUrl.'/saisie-rapide"', $html);
        $this->assertStringContainsString('href="'.$appUrl.'/parametres"', $html);
    }
}
