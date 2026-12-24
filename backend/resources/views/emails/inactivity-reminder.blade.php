{{--
    Email de relance des comptes inactifs.
    Mise en page en tableaux et styles en ligne : seule approche rendue de
    façon fiable par Gmail, Outlook et Apple Mail. Couleurs reprises du thème
    clair de l'application (crème, vert sapin, or).
--}}
@php
    $font = "'Manrope', 'Segoe UI', Helvetica, Arial, sans-serif";
    $features = [
        ['emoji' => '⚡', 'bg' => '#DCEAE3', 'title' => 'Notez vos dépenses en 10 secondes', 'text' => 'La saisie rapide vous laisse rattraper les derniers jours sans effort.', 'url' => $appUrl.'/saisie-rapide'],
        ['emoji' => '📊', 'bg' => '#F3E7CC', 'title' => 'Voyez où part votre budget', 'text' => 'Un coup d\'œil suffit pour savoir où vous en êtes ce mois-ci.', 'url' => $appUrl.'/budgets'],
        ['emoji' => '🎯', 'bg' => '#F6E2D8', 'title' => 'Faites grandir votre épargne', 'text' => 'Fixez-vous un petit objectif et regardez-le avancer, pas à pas.', 'url' => $appUrl.'/epargnes'],
    ];
@endphp
<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>{{ $subject }}</title>
    <style>
        @media only screen and (max-width: 620px) {
            .card { padding: 30px 20px !important; }
            .hero { font-size: 25px !important; }
        }
    </style>
</head>
<body style="margin:0; padding:0; background-color:#F6F4EF; -webkit-text-size-adjust:100%;">
    {{-- Aperçu affiché dans la liste des emails --}}
    <div style="display:none; font-size:1px; line-height:1px; max-height:0; max-width:0; overflow:hidden; color:#F6F4EF; mso-hide:all;">
        Vos données vous attendent, exactement là où vous les avez laissées. Quelques minutes suffisent pour reprendre la main.
    </div>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F6F4EF;">
        <tr>
            <td align="center" style="padding:32px 12px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">

                    {{-- Marque --}}
                    <tr>
                        <td align="center" style="padding-bottom:24px;">
                            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                                <tr>
                                    <td width="34" height="34" align="center" valign="middle" style="width:34px; height:34px; background-color:#FBF5E6; border:3px solid #C9A45C; border-radius:50%; font-family:{!! $font !!}; font-size:16px; font-weight:800; color:#2F6F5E;">F</td>
                                    <td style="padding-left:10px; font-family:{!! $font !!}; font-size:20px; font-weight:800; letter-spacing:-0.3px; color:#1E2A2B;">Fin-Track</td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    {{-- Carte principale --}}
                    <tr>
                        <td class="card" style="background-color:#FFFFFF; border-radius:20px; padding:36px 28px 32px; border:1px solid #ECE7DC;">
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                                <tr>
                                    <td style="font-family:{!! $font !!}; font-size:13px; font-weight:600; letter-spacing:1.2px; text-transform:uppercase; color:#2F6F5E; padding-bottom:10px;">
                                        🌱 &nbsp;Un petit mot de notre part
                                    </td>
                                </tr>
                                <tr>
                                    <td class="hero" style="font-family:{!! $font !!}; font-size:27px; line-height:1.25; font-weight:800; letter-spacing:-0.5px; color:#1E2A2B; padding-bottom:16px;">
                                        {{ $firstName !== '' ? "Vous nous avez manqué, {$firstName}" : 'Vous nous avez manqué' }}&nbsp;!
                                    </td>
                                </tr>
                                <tr>
                                    <td style="font-family:{!! $font !!}; font-size:16px; line-height:1.65; color:#3D4A4A; padding-bottom:12px;">
                                        Cela fait <strong style="color:#1E2A2B;">{{ $elapsed }}</strong> que nous ne vous avons pas vu sur <span style="white-space:nowrap;">Fin-Track</span>.
                                        La vie va vite, on le sait bien&nbsp;: c'est justement pour ça que nous sommes là, pour vous aider à garder un œil serein sur votre argent, sans prise de tête.
                                    </td>
                                </tr>
                                <tr>
                                    <td style="font-family:{!! $font !!}; font-size:16px; line-height:1.65; color:#3D4A4A; padding-bottom:28px;">
                                        Vos données vous attendent, exactement là où vous les avez laissées. Quelques minutes suffisent pour reprendre la main&nbsp;:
                                    </td>
                                </tr>

                                {{-- Trois idées pour revenir --}}
                                @foreach ($features as $feature)
                                    <tr>
                                        <td style="padding-bottom:14px;">
                                            <a href="{{ $feature['url'] }}" style="text-decoration:none; display:block;">
                                                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FBFAF7; border:1px solid #F0ECE3; border-radius:14px;">
                                                    <tr>
                                                        <td width="60" valign="middle" style="padding:16px 0 16px 16px;">
                                                            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                                                                <tr>
                                                                    <td width="44" height="44" align="center" valign="middle" style="width:44px; height:44px; background-color:{{ $feature['bg'] }}; border-radius:12px; font-size:22px; line-height:44px;">{{ $feature['emoji'] }}</td>
                                                                </tr>
                                                            </table>
                                                        </td>
                                                        <td valign="middle" style="padding:16px 12px 16px 4px; font-family:{!! $font !!};">
                                                            <div style="font-size:15px; font-weight:800; color:#1E2A2B; padding-bottom:3px;">{{ $feature['title'] }}</div>
                                                            <div style="font-size:14px; line-height:1.5; color:#5E6B6A;">{{ $feature['text'] }}</div>
                                                        </td>
                                                        <td width="28" valign="middle" style="padding-right:16px; font-family:{!! $font !!}; font-size:18px; font-weight:800; color:#2F6F5E;">&rsaquo;</td>
                                                    </tr>
                                                </table>
                                            </a>
                                        </td>
                                    </tr>
                                @endforeach

                                {{-- Bouton principal --}}
                                <tr>
                                    <td align="center" style="padding:18px 0 30px;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                                            <tr>
                                                <td align="center" bgcolor="#2F6F5E" style="background-color:#2F6F5E; border-radius:999px; mso-padding-alt:16px 34px;">
                                                    <a href="{{ $appUrl }}/" style="display:inline-block; padding:16px 34px; font-family:{!! $font !!}; font-size:16px; font-weight:800; color:#FFFFFF; text-decoration:none; border-radius:999px;">
                                                        Reprendre là où je m'étais arrêté &rarr;
                                                    </a>
                                                </td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>

                                {{-- Encouragement --}}
                                <tr>
                                    <td style="background-color:#FBF5E6; border-left:4px solid #C9A45C; border-radius:10px; padding:16px 18px; font-family:{!! $font !!}; font-size:15px; line-height:1.6; font-style:italic; color:#6B5320;">
                                        « Chaque petite dépense notée est un pas de plus vers des finances plus sereines. On avance ensemble, à votre rythme. »
                                    </td>
                                </tr>

                                {{-- Signature --}}
                                <tr>
                                    <td style="padding-top:28px; font-family:{!! $font !!}; font-size:16px; line-height:1.6; color:#3D4A4A;">
                                        À très vite,<br>
                                        <strong style="color:#1E2A2B;">L'équipe Fin-Track</strong> 💚
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    {{-- Pied de page --}}
                    <tr>
                        <td align="center" style="padding:24px 24px 0; font-family:{!! $font !!}; font-size:12px; line-height:1.6; color:#8A9493;">
                            Vous recevez cet email car vous avez un compte Fin-Track.<br>
                            Vous préférez ne plus en recevoir&nbsp;? Désactivez les notifications par email dans
                            <a href="{{ $appUrl }}/parametres" style="color:#2F6F5E; text-decoration:underline;">vos paramètres</a>.
                        </td>
                    </tr>
                    <tr>
                        <td align="center" style="padding:12px 24px 0; font-family:{!! $font !!}; font-size:12px; color:#A9B1B0;">
                            © {{ date('Y') }} Fin-Track · Gérez vos finances, sereinement.
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
