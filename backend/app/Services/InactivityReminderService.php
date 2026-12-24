<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\User;
use App\Notifications\InactivityReminderNotification;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Relance par email des comptes inactifs, déclenchée à la main depuis
 * l'espace d'administration.
 *
 * Un compte est relançable s'il :
 *  - n'a pas utilisé l'application depuis au moins N jours (dernière session
 *    utilisée, dernière connexion, ou à défaut date d'inscription) ;
 *  - a une adresse email vérifiée ;
 *  - n'a pas désactivé les notifications par email ;
 *  - n'est pas administrateur ;
 *  - n'a pas déjà été relancé pendant le délai de carence.
 */
class InactivityReminderService
{
    /** Délai minimal entre deux relances d'un même compte. */
    public const COOLDOWN_DAYS = 7;

    /** Nombre maximal de relances par envoi. */
    public const MAX_PER_SEND = 500;

    public const AUDIT_ACTION = 'admin.reminder.sent';

    public function __construct(private readonly AuditService $audit) {}

    /**
     * Comptes inactifs depuis au moins `$days` jours, du plus ancien au plus
     * récent.
     *
     * @return Collection<int, array{user: User, last_active_at: CarbonImmutable, days_inactive: int}>
     */
    public function candidates(int $days): Collection
    {
        $now = CarbonImmutable::now();
        $threshold = $now->subDays($days);
        $cooldown = $now->subDays(self::COOLDOWN_DAYS);

        $lastToken = DB::table('personal_access_tokens')
            ->selectRaw('max(coalesce(last_used_at, created_at))')
            ->whereColumn('tokenable_id', 'users.id')
            ->where('tokenable_type', User::class);

        $lastLogin = DB::table('auditlogs')
            ->selectRaw('max(created_at)')
            ->whereColumn('user_id', 'users.id')
            ->where('action', AuditService::LOGIN_SUCCEEDED);

        return User::query()
            ->select('users.*')
            ->selectSub($lastToken, 'last_token_at')
            ->selectSub($lastLogin, 'last_login_at')
            ->whereNotNull('email_verified_at')
            ->where(fn ($q) => $q->whereNull('last_reminder_sent_at')->orWhere('last_reminder_sent_at', '<', $cooldown))
            ->get()
            ->reject(fn (User $user) => $user->isAdmin() || ($user->preferences['notifications_enabled'] ?? true) === false)
            ->map(function (User $user) use ($now) {
                $lastActive = collect([$user->getAttribute('last_token_at'), $user->getAttribute('last_login_at'), $user->created_at])
                    ->filter()
                    ->map(fn ($date) => CarbonImmutable::parse($date))
                    ->max() ?? $now; // date inconnue : considéré comme actif, donc pas relancé

                return [
                    'user' => $user,
                    'last_active_at' => $lastActive,
                    'days_inactive' => (int) floor($lastActive->diffInDays($now)),
                ];
            })
            ->filter(fn (array $row) => $row['last_active_at']->lte($threshold))
            ->sortBy(fn (array $row) => $row['last_active_at']->getTimestamp())
            ->values();
    }

    /**
     * Envoie la relance aux comptes choisis parmi les relançables. Les
     * identifiants qui ne le sont pas (ou plus) sont ignorés.
     *
     * @param  list<string>|null  $userIds  null : tous les comptes relançables
     * @return array{sent: int, skipped: int}
     */
    public function send(int $days, ?array $userIds, User $admin): array
    {
        $candidates = $this->candidates($days);

        if ($userIds !== null) {
            $wanted = array_flip($userIds);
            $candidates = $candidates->filter(fn (array $row) => isset($wanted[$row['user']->id]));
        }

        $candidates = $candidates->take(self::MAX_PER_SEND);

        foreach ($candidates as $row) {
            $row['user']->notify(new InactivityReminderNotification($row['days_inactive']));
        }

        if ($candidates->isNotEmpty()) {
            User::query()
                ->whereIn('id', $candidates->map(fn (array $row) => $row['user']->id))
                ->update(['last_reminder_sent_at' => now()]);
        }

        $this->audit->log(self::AUDIT_ACTION, $admin, [
            'new_values' => ['days' => $days, 'sent' => $candidates->count()],
        ]);

        $requested = $userIds === null ? $candidates->count() : count($userIds);

        return [
            'sent' => $candidates->count(),
            'skipped' => max(0, $requested - $candidates->count()),
        ];
    }
}
