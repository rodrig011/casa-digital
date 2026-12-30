import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' show lerpDouble;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.light,
      statusBarBrightness: Brightness.dark,
    ),
  );
  runApp(ClientiaApp(auth: DemoAuthDelegate()));
}

class ClientiaColors {
  static const electric = Color(0xFF4A5BFF);
  static const navy = Color(0xFF111827);
  static const surface = Color(0xFFFFFFFF);
  static const border = Color(0xFFE2E8F0);
  static const icon = Color(0xFF94A3B8);
  static const text = Color(0xFF0F172A);
  static const muted = Color(0xFF64748B);
  static const loginSubtitle = Color(0xFFCBD5E1);
  static const signUpSubtitle = Color(0xFFDDE1FF);
  static const lightBlue = Color(0xFFA9B4FF);
  static const error = Color(0xFFE5484D);
}

TextStyle clientiaText(
  double size,
  FontWeight weight,
  Color color, {
  double? height,
  double? letterSpacing,
}) {
  return TextStyle(
    fontFamily: 'Inter',
    fontFamilyFallback: const ['Poppins', 'SF Pro Text', 'Roboto', 'Helvetica Neue', 'Arial'],
    fontSize: size,
    fontWeight: weight,
    color: color,
    height: height,
    letterSpacing: letterSpacing,
  );
}

enum SocialProvider { google, facebook, apple, discord, tiktok }

extension SocialProviderLabel on SocialProvider {
  String get label => switch (this) {
        SocialProvider.google => 'Google',
        SocialProvider.facebook => 'Facebook',
        SocialProvider.apple => 'Apple',
        SocialProvider.discord => 'Discord',
        SocialProvider.tiktok => 'TikTok',
      };
}

class AuthUser {
  const AuthUser({required this.name, required this.email, this.provider});

  final String name;
  final String email;
  final SocialProvider? provider;

  String get firstName {
    final parts = name.trim().split(RegExp(r'\s+'));
    return parts.isEmpty || parts.first.isEmpty ? 'there' : parts.first;
  }
}

class AuthException implements Exception {
  const AuthException(this.message);

  final String message;

  @override
  String toString() => message;
}

abstract class AuthDelegate {
  Future<AuthUser> logIn({required String email, required String password});

  Future<AuthUser> signUp({
    required String name,
    required String email,
    required String password,
  });

  Future<AuthUser> continueWithSocialProvider(SocialProvider provider);

  Future<void> sendResetCode({required String email});

  Future<bool> verifyResetCode({required String email, required String code});
}

class _DemoAccount {
  const _DemoAccount({required this.name, required this.password});

  final String name;
  final String password;
}

class DemoAuthDelegate implements AuthDelegate {
  DemoAuthDelegate({this.latency = const Duration(milliseconds: 1200)});

  static const demoEmail = 'demo@clientiatech.com';
  static const demoPassword = 'clientia2027';
  static const demoResetCode = '246810';

  final Duration latency;

  final Map<String, _DemoAccount> _accounts = {
    demoEmail: const _DemoAccount(name: 'Demo User', password: demoPassword),
  };
  final Set<String> _pendingResets = {};

  String _normalize(String email) => email.trim().toLowerCase();

  @override
  Future<AuthUser> logIn({required String email, required String password}) async {
    await Future<void>.delayed(latency);
    final key = _normalize(email);
    final account = _accounts[key];
    if (account == null || account.password != password) {
      throw const AuthException("That email and password don't match.");
    }
    return AuthUser(name: account.name, email: key);
  }

  @override
  Future<AuthUser> signUp({
    required String name,
    required String email,
    required String password,
  }) async {
    await Future<void>.delayed(latency);
    final key = _normalize(email);
    if (_accounts.containsKey(key)) {
      throw const AuthException('An account with this email already exists.');
    }
    _accounts[key] = _DemoAccount(name: name.trim(), password: password);
    return AuthUser(name: name.trim(), email: key);
  }

  @override
  Future<AuthUser> continueWithSocialProvider(SocialProvider provider) async {
    await Future<void>.delayed(latency);
    return AuthUser(
      name: '${provider.label} User',
      email: '${provider.name}.user@clientiatech.com',
      provider: provider,
    );
  }

  @override
  Future<void> sendResetCode({required String email}) async {
    await Future<void>.delayed(latency);
    _pendingResets.add(_normalize(email));
  }

  @override
  Future<bool> verifyResetCode({required String email, required String code}) async {
    await Future<void>.delayed(latency);
    final key = _normalize(email);
    final valid = _pendingResets.contains(key) && code.trim() == demoResetCode;
    if (valid) {
      _pendingResets.remove(key);
    }
    return valid;
  }
}

Route<T> fadeRoute<T>(Widget page, {Duration duration = const Duration(milliseconds: 650)}) {
  return PageRouteBuilder<T>(
    transitionDuration: duration,
    reverseTransitionDuration: duration,
    pageBuilder: (context, animation, secondaryAnimation) => page,
    transitionsBuilder: (context, animation, secondaryAnimation, child) {
      return FadeTransition(
        opacity: CurvedAnimation(parent: animation, curve: Curves.easeOutCubic),
        child: child,
      );
    },
  );
}

class ClientiaApp extends StatelessWidget {
  const ClientiaApp({super.key, required this.auth});

  final AuthDelegate auth;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Clientia',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        fontFamily: 'Inter',
        scaffoldBackgroundColor: ClientiaColors.surface,
        colorScheme: ColorScheme.fromSeed(
          seedColor: ClientiaColors.electric,
          primary: ClientiaColors.electric,
          surface: ClientiaColors.surface,
          error: ClientiaColors.error,
        ),
        textSelectionTheme: const TextSelectionThemeData(
          cursorColor: ClientiaColors.electric,
          selectionHandleColor: ClientiaColors.electric,
        ),
      ),
      home: SplashScreen(auth: auth),
    );
  }
}

class ClientiaLogo extends StatelessWidget {
  const ClientiaLogo({
    super.key,
    this.size = 48,
    this.primary = Colors.white,
    this.secondary = ClientiaColors.lightBlue,
  });

  final double size;
  final Color primary;
  final Color secondary;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: size,
      child: CustomPaint(painter: _ClientiaLogoPainter(primary: primary, secondary: secondary)),
    );
  }
}

class _ClientiaLogoPainter extends CustomPainter {
  const _ClientiaLogoPainter({required this.primary, required this.secondary});

  final Color primary;
  final Color secondary;

  static const _aspect = 374 / 426;
  static const List<double> _symbol = [0.2647, 0.9862, 0.2540, 0.9869, 0.2433, 0.9840, 0.2289, 0.9718, 0.2251, 0.9624, 0.2249, 0.9531, 0.2340, 0.9366, 0.6045, 0.5657, 0.8449, 0.3291, 0.8495, 0.3333, 0.8503, 0.3545, 0.8489, 0.7911, 0.8449, 0.7927, 0.8369, 0.7873, 0.6952, 0.6617, 0.6904, 0.6549, 0.6941, 0.6479, 0.7326, 0.6134, 0.7406, 0.6164, 0.7754, 0.6462, 0.7810, 0.6455, 0.7826, 0.5188, 0.7816, 0.4906, 0.7781, 0.4864, 0.7487, 0.5117, 0.6070, 0.6533, 0.6035, 0.6596, 0.6070, 0.6653, 0.6631, 0.7153, 0.7963, 0.8333, 0.8209, 0.8528, 0.8449, 0.8603, 0.8717, 0.8599, 0.8904, 0.8521, 0.9064, 0.8354, 0.9136, 0.8216, 0.9160, 0.8052, 0.9158, 0.2160, 0.9152, 0.1808, 0.9118, 0.1744, 0.9037, 0.1791, 0.8690, 0.2136, 0.1821, 0.9014, 0.1738, 0.9068, 0.1631, 0.9101, 0.1444, 0.9089, 0.1291, 0.8991, 0.1233, 0.8826, 0.1251, 0.8709, 0.1334, 0.8592, 0.8941, 0.0986, 0.9053, 0.0845, 0.9011, 0.0822, 0.8824, 0.0843, 0.1310, 0.1864, 0.1123, 0.1911, 0.0989, 0.1995, 0.0874, 0.2136, 0.0829, 0.2277, 0.0848, 0.2465, 0.0933, 0.2606, 0.1096, 0.2749, 0.2326, 0.3653, 0.2505, 0.3779, 0.2567, 0.3791, 0.2628, 0.3756, 0.2914, 0.3469, 0.2952, 0.3380, 0.1751, 0.2488, 0.1711, 0.2441, 0.1738, 0.2404, 0.7219, 0.1655, 0.7326, 0.1655, 0.7348, 0.1690, 0.0882, 0.8169, 0.0749, 0.8277, 0.0588, 0.8315, 0.0428, 0.8289, 0.0286, 0.8169, 0.0238, 0.8005, 0.0262, 0.7911, 0.0316, 0.7840, 0.5455, 0.2700, 0.5591, 0.2535, 0.5535, 0.2505, 0.5294, 0.2533, 0.3770, 0.2739, 0.3350, 0.2817, 0.3340, 0.2840, 0.3374, 0.2887, 0.3896, 0.3286, 0.3917, 0.3333, 0.3896, 0.3380, 0.0775, 0.6514, 0.0615, 0.6608, 0.0428, 0.6624, 0.0294, 0.6570, 0.0195, 0.6455, 0.0163, 0.6315, 0.0214, 0.6174, 0.1901, 0.4484, 0.2056, 0.4319, 0.2072, 0.4272, 0.2011, 0.4202, 0.0567, 0.3146, 0.0342, 0.2911, 0.0203, 0.2653, 0.0150, 0.2347, 0.0211, 0.1995, 0.0337, 0.1761, 0.0481, 0.1599, 0.0703, 0.1432, 0.0909, 0.1333, 0.1123, 0.1279, 0.9358, 0.0157, 0.9519, 0.0155, 0.9652, 0.0200, 0.9775, 0.0305, 0.9826, 0.0469, 0.9832, 0.8075, 0.9770, 0.8451, 0.9618, 0.8732, 0.9492, 0.8878, 0.9310, 0.9014, 0.9118, 0.9117, 0.8930, 0.9183, 0.8717, 0.9211, 0.8396, 0.9214, 0.8209, 0.9183, 0.7995, 0.9113, 0.7834, 0.9033, 0.7701, 0.8934, 0.5642, 0.7117, 0.5561, 0.7077, 0.5372, 0.7230, 0.2866, 0.9742, 0.2754, 0.9824, 0.2647, 0.9862];

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.shortestSide;
    final center = size.center(Offset.zero);
    canvas.drawCircle(center, s / 2, Paint()..color = secondary.withAlpha(46));

    final markHeight = s * 0.62;
    final markWidth = markHeight * _aspect;
    final origin = Offset(center.dx - markWidth / 2, center.dy - markHeight / 2);
    final path = Path()..fillType = PathFillType.evenOdd;
    for (var i = 0; i < _symbol.length; i += 2) {
      final point = origin + Offset(_symbol[i] * markWidth, _symbol[i + 1] * markHeight);
      if (i == 0) {
        path.moveTo(point.dx, point.dy);
      } else {
        path.lineTo(point.dx, point.dy);
      }
    }
    path.close();
    canvas.drawPath(path, Paint()..color = primary..isAntiAlias = true);
  }

  @override
  bool shouldRepaint(_ClientiaLogoPainter oldDelegate) {
    return oldDelegate.primary != primary || oldDelegate.secondary != secondary;
  }
}

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key, required this.auth});

  final AuthDelegate auth;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1500),
  );
  late final Animation<double> _logoIn = CurvedAnimation(
    parent: _controller,
    curve: const Interval(0.0, 0.45, curve: Curves.easeOutBack),
  );
  late final Animation<double> _reveal = CurvedAnimation(
    parent: _controller,
    curve: const Interval(0.4, 0.85, curve: Curves.easeInOutCubic),
  );
  late final Animation<double> _textIn = CurvedAnimation(
    parent: _controller,
    curve: const Interval(0.55, 1.0, curve: Curves.easeOutCubic),
  );
  Timer? _exitTimer;

  @override
  void initState() {
    super.initState();
    _controller.addStatusListener((status) {
      if (status == AnimationStatus.completed) {
        _exitTimer = Timer(const Duration(milliseconds: 350), _goToAuth);
      }
    });
    _controller.forward();
  }

  void _goToAuth() {
    if (!mounted) return;
    Navigator.of(context).pushReplacement(fadeRoute<void>(AuthScreen(auth: widget.auth)));
  }

  @override
  void dispose() {
    _exitTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: ClientiaColors.electric,
        body: Center(
          child: AnimatedBuilder(
            animation: _controller,
            builder: (context, _) {
              final logoProgress = _logoIn.value;
              final scale = 0.5 + 0.6 * logoProgress - 0.1 * _reveal.value;
              return Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Opacity(
                    opacity: logoProgress.clamp(0.0, 1.0),
                    child: Transform.scale(
                      scale: scale,
                      child: const ClientiaLogo(size: 76),
                    ),
                  ),
                  ClipRect(
                    child: Align(
                      alignment: Alignment.centerLeft,
                      widthFactor: _reveal.value,
                      child: Padding(
                        padding: const EdgeInsets.only(left: 16),
                        child: Opacity(
                          opacity: _textIn.value,
                          child: Transform.translate(
                            offset: Offset(-18 * (1 - _textIn.value), 0),
                            child: Text(
                              'Clientia',
                              style: clientiaText(48, FontWeight.w700, Colors.white, letterSpacing: -1.2),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

enum AuthMode { logIn, signUp }

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, required this.auth, this.initialMode = AuthMode.logIn});

  final AuthDelegate auth;
  final AuthMode initialMode;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> with SingleTickerProviderStateMixin {
  late final AnimationController _modeController = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 650),
    value: widget.initialMode == AuthMode.signUp ? 1 : 0,
  );
  late final Animation<double> _modeProgress = CurvedAnimation(
    parent: _modeController,
    curve: Curves.easeInOutCubic,
  );
  late AuthMode _mode = widget.initialMode;

  final _logInFormKey = GlobalKey<FormState>();
  final _signUpFormKey = GlobalKey<FormState>();

  final _logInEmail = TextEditingController();
  final _logInPassword = TextEditingController();
  final _signUpName = TextEditingController();
  final _signUpEmail = TextEditingController();
  final _signUpPassword = TextEditingController();
  final _signUpConfirm = TextEditingController();

  bool _submitting = false;
  SocialProvider? _socialLoading;

  bool get _busy => _submitting || _socialLoading != null;
  bool get _isLogIn => _mode == AuthMode.logIn;

  static final _emailPattern = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$');

  @override
  void dispose() {
    _modeController.dispose();
    _logInEmail.dispose();
    _logInPassword.dispose();
    _signUpName.dispose();
    _signUpEmail.dispose();
    _signUpPassword.dispose();
    _signUpConfirm.dispose();
    super.dispose();
  }

  String? _validateEmail(String? value) {
    final email = value?.trim() ?? '';
    if (email.isEmpty) return 'Enter your email';
    if (!_emailPattern.hasMatch(email)) return 'Enter a valid email';
    return null;
  }

  void _switchMode(AuthMode mode) {
    if (_busy || mode == _mode) return;
    FocusScope.of(context).unfocus();
    HapticFeedback.selectionClick();
    if (mode == AuthMode.signUp && _signUpEmail.text.isEmpty) {
      _signUpEmail.text = _logInEmail.text.trim();
    } else if (mode == AuthMode.logIn && _logInEmail.text.isEmpty) {
      _logInEmail.text = _signUpEmail.text.trim();
    }
    setState(() => _mode = mode);
    if (mode == AuthMode.signUp) {
      _modeController.forward();
    } else {
      _modeController.reverse();
    }
  }

  void _showMessage(String message, {bool error = false}) {
    final messenger = ScaffoldMessenger.of(context);
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          backgroundColor: error ? ClientiaColors.error : ClientiaColors.navy,
          margin: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          content: Row(
            children: [
              Icon(
                error ? Icons.error_outline_rounded : Icons.check_circle_outline_rounded,
                color: Colors.white,
                size: 20,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(message, style: clientiaText(14, FontWeight.w500, Colors.white)),
              ),
            ],
          ),
        ),
      );
  }

  void _enter(AuthUser user) {
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    Navigator.of(context).pushReplacement(
      fadeRoute<void>(HomeScreen(user: user, auth: widget.auth)),
    );
  }

  Future<void> _run(Future<AuthUser> Function() action, {SocialProvider? provider}) async {
    FocusScope.of(context).unfocus();
    setState(() {
      if (provider == null) {
        _submitting = true;
      } else {
        _socialLoading = provider;
      }
    });
    try {
      final user = await action();
      if (!mounted) return;
      _enter(user);
    } on AuthException catch (e) {
      if (mounted) _showMessage(e.message, error: true);
    } catch (_) {
      if (mounted) _showMessage('Something went wrong. Please try again.', error: true);
    } finally {
      if (mounted) {
        setState(() {
          _submitting = false;
          _socialLoading = null;
        });
      }
    }
  }

  void _submitLogIn() {
    if (_busy) return;
    if (!(_logInFormKey.currentState?.validate() ?? false)) return;
    _run(() => widget.auth.logIn(
          email: _logInEmail.text.trim(),
          password: _logInPassword.text,
        ));
  }

  void _submitSignUp() {
    if (_busy) return;
    if (!(_signUpFormKey.currentState?.validate() ?? false)) return;
    _run(() => widget.auth.signUp(
          name: _signUpName.text.trim(),
          email: _signUpEmail.text.trim(),
          password: _signUpPassword.text,
        ));
  }

  void _continueWith(SocialProvider provider) {
    if (_busy) return;
    _run(() => widget.auth.continueWithSocialProvider(provider), provider: provider);
  }

  Future<void> _openReset() async {
    if (_busy) return;
    FocusScope.of(context).unfocus();
    final verified = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ClientiaColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (context) => ResetPasswordSheet(
        auth: widget.auth,
        initialEmail: _logInEmail.text.trim(),
      ),
    );
    if (verified == true && mounted) {
      _showMessage('Code verified. You can now set a new password.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: ClientiaColors.surface,
        body: GestureDetector(
          behavior: HitTestBehavior.translucent,
          onTap: () => FocusScope.of(context).unfocus(),
          child: SingleChildScrollView(
            physics: const ClampingScrollPhysics(),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _buildHeader(context),
                Padding(
                  padding: EdgeInsets.fromLTRB(24, 4, 24, bottomInset + 24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      AnimatedSize(
                        duration: const Duration(milliseconds: 420),
                        curve: Curves.easeInOutCubic,
                        alignment: Alignment.topCenter,
                        child: AnimatedSwitcher(
                          duration: const Duration(milliseconds: 380),
                          switchInCurve: Curves.easeOutCubic,
                          switchOutCurve: Curves.easeInCubic,
                          transitionBuilder: (child, animation) {
                            final slide = Tween<Offset>(
                              begin: const Offset(0, 0.04),
                              end: Offset.zero,
                            ).animate(animation);
                            return FadeTransition(
                              opacity: animation,
                              child: SlideTransition(position: slide, child: child),
                            );
                          },
                          layoutBuilder: (current, previous) => Stack(
                            alignment: Alignment.topCenter,
                            children: [...previous, if (current != null) current],
                          ),
                          child: _isLogIn ? _buildLogInForm() : _buildSignUpForm(),
                        ),
                      ),
                      const SizedBox(height: 26),
                      const _OrDivider(),
                      const SizedBox(height: 20),
                      _buildSocialRow(),
                      const SizedBox(height: 26),
                      _buildFooter(),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildHeader(BuildContext context) {
    final screenHeight = MediaQuery.sizeOf(context).height;
    return AnimatedBuilder(
      animation: _modeProgress,
      builder: (context, _) {
        final t = _modeProgress.value;
        final height = math.max(270.0, screenHeight * lerpDouble(0.35, 0.31, t)!);
        final color = Color.lerp(ClientiaColors.navy, ClientiaColors.electric, t)!;
        return ClipPath(
          clipper: HeaderClipper(t),
          child: Container(
            height: height,
            color: color,
            child: Stack(
              children: [
                Positioned.fill(child: CustomPaint(painter: _HeaderRingsPainter(t))),
                SafeArea(
                  bottom: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(24, 14, 24, 66),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const ClientiaLogo(size: 34),
                            const SizedBox(width: 10),
                            Text(
                              'Clientia',
                              style: clientiaText(22, FontWeight.w700, Colors.white, letterSpacing: -0.4),
                            ),
                          ],
                        ),
                        const Spacer(),
                        _HeaderSwitcher(
                          child: Text(
                            _isLogIn ? 'Welcome Back' : 'Create Something New',
                            key: ValueKey(_mode),
                            style: clientiaText(32, FontWeight.w700, Colors.white, height: 1.1, letterSpacing: -0.8),
                          ),
                        ),
                        const SizedBox(height: 8),
                        _HeaderSwitcher(
                          delay: true,
                          child: Text(
                            _isLogIn ? 'Pick up right where you left off' : 'Set up your account in under a minute',
                            key: ValueKey('subtitle-$_mode'),
                            style: clientiaText(
                              15,
                              FontWeight.w400,
                              _isLogIn ? ClientiaColors.loginSubtitle : ClientiaColors.signUpSubtitle,
                              height: 1.4,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildLogInForm() {
    return AutofillGroup(
      key: const ValueKey('log-in-form'),
      child: Form(
        key: _logInFormKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 12),
            ClientiaTextField(
              controller: _logInEmail,
              hint: 'Email',
              icon: Icons.mail_outline_rounded,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.email],
              enabled: !_busy,
              validator: _validateEmail,
            ),
            const SizedBox(height: 14),
            ClientiaTextField(
              controller: _logInPassword,
              hint: 'Password',
              icon: Icons.lock_outline_rounded,
              obscure: true,
              textInputAction: TextInputAction.done,
              autofillHints: const [AutofillHints.password],
              enabled: !_busy,
              onSubmitted: (_) => _submitLogIn(),
              validator: (value) => (value == null || value.isEmpty) ? 'Enter your password' : null,
            ),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: _busy ? null : _openReset,
                style: TextButton.styleFrom(
                  foregroundColor: ClientiaColors.electric,
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 12),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: Text('Forgot password?', style: clientiaText(14, FontWeight.w600, ClientiaColors.electric)),
              ),
            ),
            const SizedBox(height: 6),
            PrimaryButton(
              label: 'Log in',
              loading: _submitting,
              onPressed: _busy ? null : _submitLogIn,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSignUpForm() {
    return AutofillGroup(
      key: const ValueKey('sign-up-form'),
      child: Form(
        key: _signUpFormKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 12),
            ClientiaTextField(
              controller: _signUpName,
              hint: 'Full name',
              icon: Icons.person_outline_rounded,
              textInputAction: TextInputAction.next,
              textCapitalization: TextCapitalization.words,
              autofillHints: const [AutofillHints.name],
              enabled: !_busy,
              validator: (value) {
                final name = value?.trim() ?? '';
                if (name.isEmpty) return 'Enter your name';
                if (name.length < 2) return 'Name is too short';
                return null;
              },
            ),
            const SizedBox(height: 14),
            ClientiaTextField(
              controller: _signUpEmail,
              hint: 'Email',
              icon: Icons.mail_outline_rounded,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.email],
              enabled: !_busy,
              validator: _validateEmail,
            ),
            const SizedBox(height: 14),
            ClientiaTextField(
              controller: _signUpPassword,
              hint: 'Password',
              icon: Icons.lock_outline_rounded,
              obscure: true,
              textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.newPassword],
              enabled: !_busy,
              validator: (value) {
                final password = value ?? '';
                if (password.isEmpty) return 'Create a password';
                if (password.length < 8) return 'Use at least 8 characters';
                return null;
              },
            ),
            const SizedBox(height: 14),
            ClientiaTextField(
              controller: _signUpConfirm,
              hint: 'Confirm password',
              icon: Icons.lock_outline_rounded,
              obscure: true,
              textInputAction: TextInputAction.done,
              autofillHints: const [AutofillHints.newPassword],
              enabled: !_busy,
              onSubmitted: (_) => _submitSignUp(),
              validator: (value) {
                if (value == null || value.isEmpty) return 'Confirm your password';
                if (value != _signUpPassword.text) return "Passwords don't match";
                return null;
              },
            ),
            const SizedBox(height: 24),
            PrimaryButton(
              label: 'Create account',
              loading: _submitting,
              onPressed: _busy ? null : _submitSignUp,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSocialRow() {
    final providers = SocialProvider.values;
    return Row(
      children: [
        for (var i = 0; i < providers.length; i++) ...[
          if (i > 0) const SizedBox(width: 10),
          Expanded(
            child: SocialButton(
              provider: providers[i],
              loading: _socialLoading == providers[i],
              dimmed: _busy && _socialLoading != providers[i],
              onPressed: _busy ? null : () => _continueWith(providers[i]),
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildFooter() {
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 300),
      child: Row(
        key: ValueKey('footer-$_mode'),
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            _isLogIn ? 'New here?' : 'Already have an account?',
            style: clientiaText(14, FontWeight.w400, ClientiaColors.muted),
          ),
          TextButton(
            onPressed: _busy ? null : () => _switchMode(_isLogIn ? AuthMode.signUp : AuthMode.logIn),
            style: TextButton.styleFrom(
              foregroundColor: ClientiaColors.electric,
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            child: Text(
              _isLogIn ? 'Sign up' : 'Log in',
              style: clientiaText(14, FontWeight.w700, ClientiaColors.electric),
            ),
          ),
        ],
      ),
    );
  }
}

class _HeaderSwitcher extends StatelessWidget {
  const _HeaderSwitcher({required this.child, this.delay = false});

  final Widget child;
  final bool delay;

  @override
  Widget build(BuildContext context) {
    return AnimatedSwitcher(
      duration: Duration(milliseconds: delay ? 520 : 440),
      switchInCurve: delay ? const Interval(0.2, 1, curve: Curves.easeOutCubic) : Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      transitionBuilder: (child, animation) {
        final slide = Tween<Offset>(
          begin: const Offset(0, 0.45),
          end: Offset.zero,
        ).animate(animation);
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(position: slide, child: child),
        );
      },
      layoutBuilder: (current, previous) => Stack(
        alignment: Alignment.bottomLeft,
        children: [...previous, if (current != null) current],
      ),
      child: child,
    );
  }
}

class HeaderClipper extends CustomClipper<Path> {
  const HeaderClipper(this.t);

  final double t;

  double _lerp(double a, double b) => a + (b - a) * t;

  @override
  Path getClip(Size size) {
    final w = size.width;
    final h = size.height;
    return Path()
      ..lineTo(0, h - _lerp(24, 64))
      ..cubicTo(
        w * _lerp(0.30, 0.25),
        h + _lerp(16, 8),
        w * _lerp(0.62, 0.70),
        h - _lerp(78, 4),
        w,
        h - _lerp(40, 30),
      )
      ..lineTo(w, 0)
      ..close();
  }

  @override
  bool shouldReclip(HeaderClipper oldClipper) => oldClipper.t != t;
}

class _HeaderRingsPainter extends CustomPainter {
  const _HeaderRingsPainter(this.t);

  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2
      ..color = Colors.white.withAlpha(22);
    final center = Offset(size.width * lerpDouble(0.96, 0.88, t)!, size.height * lerpDouble(0.18, 0.12, t)!);
    canvas.drawCircle(center, size.width * 0.28, paint);
    canvas.drawCircle(center.translate(-size.width * 0.12, 0), size.width * 0.28, paint);
    canvas.drawCircle(center, size.width * 0.48, paint..color = Colors.white.withAlpha(12));
  }

  @override
  bool shouldRepaint(_HeaderRingsPainter oldDelegate) => oldDelegate.t != t;
}

class ClientiaTextField extends StatefulWidget {
  const ClientiaTextField({
    super.key,
    required this.controller,
    required this.hint,
    required this.icon,
    this.obscure = false,
    this.enabled = true,
    this.keyboardType,
    this.textInputAction,
    this.textCapitalization = TextCapitalization.none,
    this.autofillHints,
    this.inputFormatters,
    this.validator,
    this.onSubmitted,
  });

  final TextEditingController controller;
  final String hint;
  final IconData icon;
  final bool obscure;
  final bool enabled;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final TextCapitalization textCapitalization;
  final Iterable<String>? autofillHints;
  final List<TextInputFormatter>? inputFormatters;
  final FormFieldValidator<String>? validator;
  final ValueChanged<String>? onSubmitted;

  @override
  State<ClientiaTextField> createState() => _ClientiaTextFieldState();
}

class _ClientiaTextFieldState extends State<ClientiaTextField> {
  final _focusNode = FocusNode();
  late bool _hidden = widget.obscure;

  @override
  void initState() {
    super.initState();
    _focusNode.addListener(_onFocusChange);
  }

  void _onFocusChange() => setState(() {});

  @override
  void dispose() {
    _focusNode
      ..removeListener(_onFocusChange)
      ..dispose();
    super.dispose();
  }

  OutlineInputBorder _border(Color color, [double width = 1.2]) {
    return OutlineInputBorder(
      borderRadius: BorderRadius.circular(15),
      borderSide: BorderSide(color: color, width: width),
    );
  }

  @override
  Widget build(BuildContext context) {
    final focused = _focusNode.hasFocus;
    final isEmail = widget.keyboardType == TextInputType.emailAddress;
    return TextFormField(
      controller: widget.controller,
      focusNode: _focusNode,
      enabled: widget.enabled,
      obscureText: _hidden,
      keyboardType: widget.keyboardType,
      textInputAction: widget.textInputAction,
      textCapitalization: widget.textCapitalization,
      autofillHints: widget.autofillHints,
      inputFormatters: widget.inputFormatters,
      autocorrect: !widget.obscure && !isEmail,
      enableSuggestions: !widget.obscure && !isEmail,
      validator: widget.validator,
      onFieldSubmitted: widget.onSubmitted,
      style: clientiaText(15, FontWeight.w500, ClientiaColors.text),
      cursorColor: ClientiaColors.electric,
      decoration: InputDecoration(
        hintText: widget.hint,
        hintStyle: clientiaText(15, FontWeight.w400, ClientiaColors.icon),
        filled: true,
        fillColor: ClientiaColors.surface,
        contentPadding: const EdgeInsets.symmetric(vertical: 18, horizontal: 16),
        prefixIcon: Padding(
          padding: const EdgeInsets.only(left: 16, right: 12),
          child: AnimatedSwitcher(
            duration: const Duration(milliseconds: 180),
            child: Icon(
              widget.icon,
              key: ValueKey(focused),
              size: 20,
              color: focused ? ClientiaColors.electric : ClientiaColors.icon,
            ),
          ),
        ),
        prefixIconConstraints: const BoxConstraints(minWidth: 48, minHeight: 48),
        suffixIcon: widget.obscure
            ? IconButton(
                tooltip: _hidden ? 'Show password' : 'Hide password',
                onPressed: () => setState(() => _hidden = !_hidden),
                icon: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 180),
                  transitionBuilder: (child, animation) => ScaleTransition(scale: animation, child: child),
                  child: Icon(
                    _hidden ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                    key: ValueKey(_hidden),
                    size: 20,
                    color: ClientiaColors.icon,
                  ),
                ),
              )
            : null,
        errorStyle: clientiaText(12.5, FontWeight.w500, ClientiaColors.error),
        border: _border(ClientiaColors.border),
        enabledBorder: _border(ClientiaColors.border),
        disabledBorder: _border(ClientiaColors.border),
        focusedBorder: _border(ClientiaColors.electric, 1.6),
        errorBorder: _border(ClientiaColors.error),
        focusedErrorBorder: _border(ClientiaColors.error, 1.6),
      ),
    );
  }
}

class PrimaryButton extends StatelessWidget {
  const PrimaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.loading = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 56,
      child: FilledButton(
        onPressed: onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: ClientiaColors.electric,
          foregroundColor: Colors.white,
          disabledBackgroundColor: loading ? ClientiaColors.electric : ClientiaColors.electric.withAlpha(120),
          disabledForegroundColor: Colors.white,
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        ),
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 220),
          transitionBuilder: (child, animation) => FadeTransition(
            opacity: animation,
            child: ScaleTransition(scale: Tween<double>(begin: 0.85, end: 1).animate(animation), child: child),
          ),
          child: loading
              ? const SizedBox.square(
                  key: ValueKey('loading'),
                  dimension: 22,
                  child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white),
                )
              : Text(
                  label,
                  key: ValueKey(label),
                  style: clientiaText(16, FontWeight.w700, Colors.white, letterSpacing: 0.1),
                ),
        ),
      ),
    );
  }
}

class _OrDivider extends StatelessWidget {
  const _OrDivider();

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        const Expanded(child: SizedBox(height: 1, child: ColoredBox(color: ClientiaColors.border))),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          child: Text('or continue with', style: clientiaText(13, FontWeight.w500, ClientiaColors.muted)),
        ),
        const Expanded(child: SizedBox(height: 1, child: ColoredBox(color: ClientiaColors.border))),
      ],
    );
  }
}

class SocialButton extends StatelessWidget {
  const SocialButton({
    super.key,
    required this.provider,
    required this.onPressed,
    this.loading = false,
    this.dimmed = false,
  });

  final SocialProvider provider;
  final VoidCallback? onPressed;
  final bool loading;
  final bool dimmed;

  @override
  Widget build(BuildContext context) {
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(14),
      side: const BorderSide(color: ClientiaColors.border, width: 1.2),
    );
    return Semantics(
      button: true,
      label: 'Continue with ${provider.label}',
      child: Tooltip(
        message: provider.label,
        child: AnimatedOpacity(
          duration: const Duration(milliseconds: 200),
          opacity: dimmed ? 0.45 : 1,
          child: SizedBox(
            height: 54,
            child: Material(
              color: ClientiaColors.surface,
              shape: shape,
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: onPressed,
                customBorder: shape,
                child: Center(
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 200),
                    child: loading
                        ? const SizedBox.square(
                            key: ValueKey('loading'),
                            dimension: 20,
                            child: CircularProgressIndicator(strokeWidth: 2.2, color: ClientiaColors.electric),
                          )
                        : SocialIcon(key: ValueKey(provider), provider: provider, size: 22),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class SocialIcon extends StatelessWidget {
  const SocialIcon({super.key, required this.provider, this.size = 22});

  final SocialProvider provider;
  final double size;

  @override
  Widget build(BuildContext context) {
    return switch (provider) {
      SocialProvider.google => CustomPaint(
          size: Size.square(size),
          painter: const _GoogleLogoPainter(),
        ),
      SocialProvider.facebook => Icon(Icons.facebook, size: size + 2, color: const Color(0xFF1877F2)),
      SocialProvider.apple => Icon(Icons.apple, size: size + 2, color: Colors.black),
      SocialProvider.discord => Icon(Icons.discord, size: size + 1, color: const Color(0xFF5865F2)),
      SocialProvider.tiktok => SizedBox.square(
          dimension: size + 2,
          child: Stack(
            alignment: Alignment.center,
            children: [
              Transform.translate(
                offset: const Offset(-1.2, -1.2),
                child: Icon(Icons.tiktok, size: size, color: const Color(0xFF25F4EE)),
              ),
              Transform.translate(
                offset: const Offset(1.2, 1.2),
                child: Icon(Icons.tiktok, size: size, color: const Color(0xFFFE2C55)),
              ),
              Icon(Icons.tiktok, size: size, color: Colors.black),
            ],
          ),
        ),
    };
  }
}

class _GoogleLogoPainter extends CustomPainter {
  const _GoogleLogoPainter();

  static double _rad(double degrees) => degrees * math.pi / 180;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.shortestSide;
    final stroke = s * 0.2;
    final center = size.center(Offset.zero);
    final rect = Rect.fromCircle(center: center, radius: (s - stroke) / 2);

    Paint arc(Color color) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.butt
      ..color = color
      ..isAntiAlias = true;

    const blue = Color(0xFF4285F4);
    canvas.drawArc(rect, _rad(0), _rad(45), false, arc(blue));
    canvas.drawArc(rect, _rad(45), _rad(95), false, arc(const Color(0xFF34A853)));
    canvas.drawArc(rect, _rad(140), _rad(75), false, arc(const Color(0xFFFBBC05)));
    canvas.drawArc(rect, _rad(215), _rad(100), false, arc(const Color(0xFFEA4335)));
    canvas.drawRect(
      Rect.fromLTRB(center.dx, center.dy - stroke / 2, rect.right + stroke / 2, center.dy + stroke / 2),
      Paint()..color = blue,
    );
  }

  @override
  bool shouldRepaint(_GoogleLogoPainter oldDelegate) => false;
}

class ResetPasswordSheet extends StatefulWidget {
  const ResetPasswordSheet({super.key, required this.auth, this.initialEmail = ''});

  final AuthDelegate auth;
  final String initialEmail;

  @override
  State<ResetPasswordSheet> createState() => _ResetPasswordSheetState();
}

class _ResetPasswordSheetState extends State<ResetPasswordSheet> {
  final _formKey = GlobalKey<FormState>();
  late final _email = TextEditingController(text: widget.initialEmail);
  final _code = TextEditingController();
  bool _codeSent = false;
  bool _loading = false;
  String? _error;

  static final _emailPattern = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$');

  @override
  void dispose() {
    _email.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await widget.auth.sendResetCode(email: _email.text.trim());
      if (!mounted) return;
      setState(() {
        _codeSent = true;
        _code.clear();
      });
    } on AuthException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = "We couldn't send the code. Try again.");
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _verifyCode() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final valid = await widget.auth.verifyResetCode(email: _email.text.trim(), code: _code.text.trim());
      if (!mounted) return;
      if (valid) {
        Navigator.of(context).pop(true);
      } else {
        setState(() => _error = "That code isn't right. Check it and try again.");
      }
    } on AuthException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = "We couldn't verify the code. Try again.");
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: keyboard),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(24, 12, 24, 24),
          child: Form(
            key: _formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: ClientiaColors.border,
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
                ),
                const SizedBox(height: 24),
                AnimatedSize(
                  duration: const Duration(milliseconds: 320),
                  curve: Curves.easeInOutCubic,
                  alignment: Alignment.topCenter,
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 300),
                    layoutBuilder: (current, previous) => Stack(
                      alignment: Alignment.topCenter,
                      children: [...previous, if (current != null) current],
                    ),
                    child: _codeSent ? _buildCodeStep() : _buildEmailStep(),
                  ),
                ),
                AnimatedSwitcher(
                  duration: const Duration(milliseconds: 200),
                  child: _error == null
                      ? const SizedBox(width: double.infinity)
                      : Padding(
                          key: ValueKey(_error),
                          padding: const EdgeInsets.only(top: 12),
                          child: Text(_error!, style: clientiaText(13.5, FontWeight.w500, ClientiaColors.error)),
                        ),
                ),
                const SizedBox(height: 22),
                PrimaryButton(
                  label: _codeSent ? 'Verify code' : 'Send code',
                  loading: _loading,
                  onPressed: _loading ? null : (_codeSent ? _verifyCode : _sendCode),
                ),
                if (_codeSent) ...[
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      TextButton(
                        onPressed: _loading
                            ? null
                            : () => setState(() {
                                  _codeSent = false;
                                  _error = null;
                                }),
                        child: Text('Use another email', style: clientiaText(14, FontWeight.w600, ClientiaColors.muted)),
                      ),
                      TextButton(
                        onPressed: _loading ? null : _sendCode,
                        child: Text('Resend code', style: clientiaText(14, FontWeight.w600, ClientiaColors.electric)),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildEmailStep() {
    return Column(
      key: const ValueKey('email-step'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Reset your password', style: clientiaText(22, FontWeight.w700, ClientiaColors.text, letterSpacing: -0.4)),
        const SizedBox(height: 6),
        Text(
          "Enter the email you use for Clientia and we'll send you a 6-digit code.",
          style: clientiaText(14.5, FontWeight.w400, ClientiaColors.muted, height: 1.45),
        ),
        const SizedBox(height: 20),
        ClientiaTextField(
          controller: _email,
          hint: 'Email',
          icon: Icons.mail_outline_rounded,
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.email],
          enabled: !_loading,
          onSubmitted: (_) => _sendCode(),
          validator: (value) {
            final email = value?.trim() ?? '';
            if (email.isEmpty) return 'Enter your email';
            if (!_emailPattern.hasMatch(email)) return 'Enter a valid email';
            return null;
          },
        ),
      ],
    );
  }

  Widget _buildCodeStep() {
    return Column(
      key: const ValueKey('code-step'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Check your inbox', style: clientiaText(22, FontWeight.w700, ClientiaColors.text, letterSpacing: -0.4)),
        const SizedBox(height: 6),
        Text(
          'We sent a 6-digit code to ${_email.text.trim()}.',
          style: clientiaText(14.5, FontWeight.w400, ClientiaColors.muted, height: 1.45),
        ),
        if (widget.auth is DemoAuthDelegate) ...[
          const SizedBox(height: 4),
          Text(
            'Demo code: ${DemoAuthDelegate.demoResetCode}',
            style: clientiaText(13.5, FontWeight.w600, ClientiaColors.electric),
          ),
        ],
        const SizedBox(height: 20),
        ClientiaTextField(
          controller: _code,
          hint: '6-digit code',
          icon: Icons.dialpad_rounded,
          keyboardType: TextInputType.number,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.oneTimeCode],
          inputFormatters: [
            FilteringTextInputFormatter.digitsOnly,
            LengthLimitingTextInputFormatter(6),
          ],
          enabled: !_loading,
          onSubmitted: (_) => _verifyCode(),
          validator: (value) => (value?.trim().length ?? 0) == 6 ? null : 'Enter the 6-digit code',
        ),
      ],
    );
  }
}

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.user, required this.auth});

  final AuthUser user;
  final AuthDelegate auth;

  @override
  Widget build(BuildContext context) {
    final initial = user.name.trim().isEmpty ? '?' : user.name.trim()[0].toUpperCase();
    final via = user.provider == null ? '' : ' with ${user.provider!.label}';
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark,
      child: Scaffold(
        backgroundColor: ClientiaColors.surface,
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const ClientiaLogo(size: 34, primary: ClientiaColors.electric, secondary: ClientiaColors.lightBlue),
                    const SizedBox(width: 10),
                    Text('Clientia', style: clientiaText(22, FontWeight.w700, ClientiaColors.navy, letterSpacing: -0.4)),
                  ],
                ),
                const Spacer(),
                Container(
                  width: 64,
                  height: 64,
                  alignment: Alignment.center,
                  decoration: const BoxDecoration(color: ClientiaColors.electric, shape: BoxShape.circle),
                  child: Text(initial, style: clientiaText(26, FontWeight.w700, Colors.white)),
                ),
                const SizedBox(height: 20),
                Text(
                  'Hi, ${user.firstName}',
                  style: clientiaText(32, FontWeight.w700, ClientiaColors.text, letterSpacing: -0.8),
                ),
                const SizedBox(height: 8),
                Text(
                  "You're signed in$via as ${user.email}.",
                  style: clientiaText(15, FontWeight.w400, ClientiaColors.muted, height: 1.45),
                ),
                const Spacer(flex: 2),
                SizedBox(
                  width: double.infinity,
                  height: 56,
                  child: OutlinedButton(
                    onPressed: () => Navigator.of(context).pushReplacement(fadeRoute<void>(AuthScreen(auth: auth))),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: ClientiaColors.text,
                      side: const BorderSide(color: ClientiaColors.border, width: 1.2),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                    ),
                    child: Text('Log out', style: clientiaText(16, FontWeight.w600, ClientiaColors.text)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
