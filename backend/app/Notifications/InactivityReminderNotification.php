<?php

declare(strict_types=1);

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Email de relance envoyé manuellement depuis l'espace d'administration aux
 * comptes qui ne se sont pas connectés depuis un moment : un rappel
 * chaleureux, sans culpabiliser, qui donne envie de revenir.
 */
class InactivityReminderNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly int $daysInactive) {}

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $firstName = trim(explode(' ', trim((string) $notifiable->name))[0]);
        $subject = $firstName !== '' ? "{$firstName}, vos finances vous attendent 🌱" : 'Vos finances vous attendent 🌱';

        // Gabarit sur mesure aux couleurs de l'application (et non le modèle
        // générique de Laravel), avec sa version texte.
        return (new MailMessage)
            ->subject($subject)
            ->view(
                ['html' => 'emails.inactivity-reminder', 'text' => 'emails.inactivity-reminder-text'],
                [
                    'subject' => $subject,
                    'firstName' => $firstName,
                    'elapsed' => $this->elapsed(),
                    'appUrl' => rtrim((string) config('app.frontend_url'), '/'),
                ],
            );
    }

    private function elapsed(): string
    {
        $days = $this->daysInactive;

        return match (true) {
            $days >= 60 => 'plus de '.intdiv($days, 30).' mois',
            $days >= 30 => 'plus d\'un mois',
            $days >= 14 => 'plus de '.intdiv($days, 7).' semaines',
            $days >= 7 => 'plus d\'une semaine',
            default => 'quelques jours',
        };
    }
}
