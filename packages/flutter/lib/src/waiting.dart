import 'package:flutter/foundation.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/widgets.dart';

import 'tappable.dart';

/// What a page of `renderPage` shows until its picture arrives, the same as an
/// image of a book: its number, and a button to try again if it failed.
///
/// It only works inside a `FlipBook`. Each new [error] is given to its
/// `onError`.
class PageWaiting extends StatefulWidget {
  /// Creates what a page shows while it waits.
  const PageWaiting({
    super.key,
    required this.pageIndex,
    required this.onWanted,
    this.error,
  });

  /// The page, from 0.
  final int pageIndex;

  /// Why the picture did not arrive, or null while it is on its way.
  final Object? error;

  /// The reader got to the page, or touched the button. Without an [error],
  /// the picture should come before the ones of other pages. With one, it
  /// should be asked for again.
  final VoidCallback onWanted;

  @override
  State<PageWaiting> createState() => _PageWaitingState();
}

class _PageWaitingState extends State<PageWaiting> {
  // Not in didChangeDependencies, that also runs later.
  late final _scope = context.getInheritedWidgetOfExactType<PageScope>()!;

  @override
  void initState() {
    super.initState();
    _tell(null);
    if (widget.error == null && _scope.open.value.contains(widget.pageIndex)) {
      // The app can answer with a setState, and this is during a build.
      SchedulerBinding.instance.addPostFrameCallback((_) {
        if (mounted && widget.error == null) widget.onWanted();
      });
    }
  }

  @override
  void didUpdateWidget(PageWaiting old) {
    super.didUpdateWidget(old);
    _tell(old.error);
  }

  void _tell(Object? known) {
    final error = widget.error;
    if (error != null && !identical(error, known)) {
      _scope.onError(error, widget.pageIndex);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<PageScope>()!;
    return WhenOpened(
      open: scope.open,
      index: widget.pageIndex,
      onOpened: widget.onWanted,
      child: Stack(
        fit: StackFit.expand,
        children: [
          PageNumber(widget.pageIndex),
          if (widget.error != null)
            RetryButton(label: scope.retry, onTap: widget.onWanted),
        ],
      ),
    );
  }
}

/// What the viewer tells to a [PageWaiting].
class PageScope extends InheritedWidget {
  const PageScope({
    super.key,
    required this.open,
    required this.retry,
    required this.onError,
    required super.child,
  });

  /// The pages that are open.
  final ValueListenable<List<int>> open;

  /// Text of the button to try again.
  final String retry;
  final void Function(Object error, int pageIndex) onError;

  @override
  bool updateShouldNotify(PageScope old) => retry != old.retry;
}

/// Tells when the reader gets to a page that was not open.
class WhenOpened extends StatefulWidget {
  const WhenOpened({
    super.key,
    required this.open,
    required this.index,
    required this.onOpened,
    required this.child,
  });

  final ValueListenable<List<int>> open;
  final int index;
  final VoidCallback onOpened;
  final Widget child;

  @override
  State<WhenOpened> createState() => _WhenOpenedState();
}

class _WhenOpenedState extends State<WhenOpened> {
  bool _open = false;

  @override
  void initState() {
    super.initState();
    _open = widget.open.value.contains(widget.index);
    widget.open.addListener(_changed);
  }

  @override
  void dispose() {
    widget.open.removeListener(_changed);
    super.dispose();
  }

  void _changed() {
    final was = _open;
    _open = widget.open.value.contains(widget.index);
    if (_open && !was) widget.onOpened();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// The number of a page that has no picture yet.
class PageNumber extends StatelessWidget {
  const PageNumber(this.index, {super.key});

  final int index;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Center(
      child: Text(
        '${index + 1}',
        style: const TextStyle(color: Color(0xFF6B6B66), fontSize: 28),
      ),
    ),
  );
}

/// The button to try again was touched, and it is about to go away.
class TryingAgain extends Notification {
  const TryingAgain();
}

/// The button to try again, under the number of the page.
class RetryButton extends StatelessWidget {
  const RetryButton({super.key, required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.only(top: 104),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: const Color(0xFF1D1D1B),
          borderRadius: BorderRadius.circular(22),
        ),
        child: Tappable(
          label: label,
          sortKey: const OrdinalSortKey(3),
          radius: 22,
          onTap: () {
            const TryingAgain().dispatch(context);
            onTap();
          },
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Center(
                widthFactor: 1,
                heightFactor: 1,
                child: ExcludeSemantics(
                  child: Text(
                    label,
                    style: const TextStyle(
                      color: Color(0xFFFDFCF8),
                      fontSize: 15,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
