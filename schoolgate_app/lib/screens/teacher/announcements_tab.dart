import 'package:flutter/material.dart';
import '../../theme/app_theme.dart';
import '../../widgets/zest.dart';

class AnnouncementsTab extends StatefulWidget {
  final List<String> classes;

  const AnnouncementsTab({Key? key, required this.classes}) : super(key: key);

  @override
  State<AnnouncementsTab> createState() => _AnnouncementsTabState();
}

class _AnnouncementsTabState extends State<AnnouncementsTab> {
  AppPalette get p => context.palette;
  final _formKey = GlobalKey<FormState>();
  String? _selectedClass;
  String? _selectedSection;
  final _titleController = TextEditingController();
  final _messageController = TextEditingController();

  final List<String> _sections = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

  @override
  void dispose() {
    _titleController.dispose();
    _messageController.dispose();
    super.dispose();
  }

  void _submitAnnouncement() {
    if (_formKey.currentState!.validate()) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Announcement posted successfully! (UI Only)')),
      );
      _titleController.clear();
      _messageController.clear();
      setState(() {
        _selectedClass = null;
        _selectedSection = null;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ZestRingIcon(icon: Icons.campaign_rounded, color: p.accent, size: 48),
              const SizedBox(width: 12),
              Text('Post Announcement', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.4)),
            ],
          ),
          const SizedBox(height: 24),
          Form(
            key: _formKey,
            child: Column(
              children: [
                if (widget.classes.isEmpty)
                  const Text('You have no assigned classes.')
                else
                  DropdownButtonFormField<String>(
                    value: _selectedClass,
                    decoration: const InputDecoration(labelText: 'Select Class', border: OutlineInputBorder()),
                    items: widget.classes.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
                    onChanged: (val) => setState(() => _selectedClass = val),
                    validator: (value) => value == null ? 'Please select a class' : null,
                  ),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  value: _selectedSection,
                  decoration: const InputDecoration(labelText: 'Select Section', border: OutlineInputBorder()),
                  items: _sections.map((s) => DropdownMenuItem(value: s, child: Text('Section $s'))).toList(),
                  onChanged: (val) => setState(() => _selectedSection = val),
                  validator: (value) => value == null ? 'Please select a section' : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _titleController,
                  decoration: const InputDecoration(labelText: 'Title', border: OutlineInputBorder()),
                  validator: (value) => value == null || value.isEmpty ? 'Please enter a title' : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _messageController,
                  maxLines: 4,
                  decoration: const InputDecoration(labelText: 'Message', border: OutlineInputBorder()),
                  validator: (value) => value == null || value.isEmpty ? 'Please enter a message' : null,
                ),
                const SizedBox(height: 24),
                SizedBox(
                  width: double.infinity,
                  height: 50,
                  child: ElevatedButton(
                    onPressed: _submitAnnouncement,
                    style: ElevatedButton.styleFrom(backgroundColor: p.accent, foregroundColor: p.onAccent, shape: const StadiumBorder(), minimumSize: const Size(double.infinity, 54)),
                    child: const Text('Post Announcement', style: TextStyle(fontSize: 16)),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
